from __future__ import annotations

import hashlib
import ipaddress
import logging
import os
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, Request, status

from app.core.audit import extract_request_meta, log_audit_event

logger = logging.getLogger("calceletrica.security")

_LUA_INCR_WITH_TTL = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('TTL', KEYS[1])
return {current, ttl}
"""


def _hash_id(raw: str) -> str:
    return hashlib.sha256(raw.strip().lower().encode("utf-8")).hexdigest()[:24]


def client_network(ip: str | None) -> str:
    """Endereço usado nas chaves de limite: IPv4 inteiro ou o /64 do IPv6, que um só cliente controla."""
    raw = (ip or "").strip()
    try:
        address = ipaddress.ip_address(raw)
    except ValueError:
        return raw or "unknown"
    if address.version == 4:
        return str(address)
    if address.ipv4_mapped:
        return str(address.ipv4_mapped)
    return str(ipaddress.IPv6Network((int(address), 64), strict=False))


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.getenv(name, str(default))))
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    count: int
    limit: int
    remaining: int
    retry_after: int


class RedisRateLimiter:
    def __init__(
        self,
        redis_client: Any = None,
        *,
        key_prefix: str = "rl",
        fail_open: bool | None = None,
    ) -> None:
        self._client = redis_client
        self._key_prefix = key_prefix
        self._fail_open = fail_open

    def set_client(self, redis_client: Any) -> None:
        self._client = redis_client

    @property
    def fail_open(self) -> bool:
        if self._fail_open is not None:
            return self._fail_open
        default_open = os.getenv("APP_ENV", "production").strip().lower() != "production"
        return _env_bool("RATE_LIMIT_FAIL_OPEN", default_open)

    async def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        redis_url = os.getenv("REDIS_URL", "").strip()
        if not redis_url:
            raise RuntimeError("REDIS_URL não configurada")
        import redis.asyncio as aioredis

        self._client = aioredis.from_url(
            redis_url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        return self._client

    def build_key(self, bucket: str, scope: str, raw_identifier: str) -> str:
        return f"{self._key_prefix}:{bucket}:{scope}:{_hash_id(raw_identifier)}"

    async def hit(
        self,
        bucket: str,
        scope: str,
        raw_identifier: str,
        *,
        limit: int,
        window_seconds: int,
    ) -> RateLimitResult:
        key = self.build_key(bucket, scope, raw_identifier)
        client = await self._get_client()
        raw_res = await client.eval(_LUA_INCR_WITH_TTL, 1, key, int(window_seconds))
        count = int(raw_res[0])
        ttl = int(raw_res[1])
        retry_after = ttl if ttl > 0 else int(window_seconds)
        allowed = count <= limit
        return RateLimitResult(
            allowed=allowed,
            count=count,
            limit=limit,
            remaining=max(0, limit - count),
            retry_after=retry_after,
        )

    async def enforce(
        self,
        request: Request,
        bucket: str,
        *,
        limit: int,
        window_seconds: int,
        identifier: str | None = None,
        account_limit: int | None = None,
        account_scope: str = "ip_id",
    ) -> RateLimitResult:
        """account_scope: "ip_id" conta por IP + conta; "id" conta por conta, somando todos os IPs."""
        meta = extract_request_meta(request)
        ip = client_network(meta.get("ip"))

        try:
            ip_res = await self.hit(
                bucket,
                "ip",
                ip,
                limit=limit,
                window_seconds=window_seconds,
            )
            if not ip_res.allowed:
                log_audit_event(
                    "rate_limit.blocked",
                    outcome="blocked",
                    actor_email=identifier,
                    request=request,
                    details={
                        "bucket": bucket,
                        "scope": "ip",
                        "limit": limit,
                        "window_s": window_seconds,
                    },
                    level=logging.WARNING,
                )
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Muitas tentativas. Aguarde {ip_res.retry_after}s e tente novamente.",
                    headers={"Retry-After": str(ip_res.retry_after)},
                )

            if identifier:
                acc_lim = account_limit if account_limit is not None else max(1, limit // 2)
                id_res = await self.hit(
                    bucket,
                    account_scope,
                    identifier if account_scope == "id" else f"{ip}|{identifier}",
                    limit=acc_lim,
                    window_seconds=window_seconds,
                )
                if not id_res.allowed:
                    log_audit_event(
                        "rate_limit.blocked",
                        outcome="blocked",
                        actor_email=identifier,
                        request=request,
                        details={
                            "bucket": bucket,
                            "scope": account_scope,
                            "limit": acc_lim,
                            "window_s": window_seconds,
                        },
                        level=logging.WARNING,
                    )
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"Muitas tentativas para esta conta. Aguarde {id_res.retry_after}s.",
                        headers={"Retry-After": str(id_res.retry_after)},
                    )
                return id_res

            return ip_res
        except HTTPException:
            raise
        except Exception as exc:
            logger.warning("Falha no Redis para rate limit (%s): %s", bucket, exc)
            if self.fail_open:
                return RateLimitResult(
                    allowed=True,
                    count=0,
                    limit=limit,
                    remaining=limit,
                    retry_after=0,
                )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Serviço temporariamente indisponível. Tente novamente em instantes.",
            )

    async def reset(self, bucket: str, scope: str, raw_identifier: str) -> None:
        try:
            client = await self._get_client()
            await client.delete(self.build_key(bucket, scope, raw_identifier))
        except Exception as exc:
            logger.warning("Não foi possível limpar chave de rate limit: %s", exc)


rate_limiter = RedisRateLimiter()


async def enforce_login_rate_limit(request: Request, email: str | None = None) -> None:
    limit = _env_int("RATE_LIMIT_LOGIN_MAX", 10)
    window_s = _env_int("RATE_LIMIT_LOGIN_WINDOW_S", 300)
    acc_limit = _env_int("RATE_LIMIT_LOGIN_ACCOUNT_MAX", 5)
    await rate_limiter.enforce(
        request,
        "login",
        limit=limit,
        window_seconds=window_s,
        identifier=email,
        account_limit=acc_limit,
    )
    if email:
        await _enforce_login_failure_cap(request, email)


# Teto de falhas por conta, somando todos os IPs: contém ataques distribuídos.
# O bloqueio é temporário e não vale para redes em que a conta já entrou; sem essa exceção,
# bastaria errar a senha de alguém de propósito para mantê-lo fora do sistema.
_FAILURES_BUCKET = "login_failures"
_KNOWN_NETWORK_TTL_S = 30 * 24 * 60 * 60


def _known_network_key(request: Request, email: str) -> str:
    network = client_network(extract_request_meta(request).get("ip"))
    return rate_limiter.build_key("login_known", "ip_id", f"{network}|{email}")


async def _enforce_login_failure_cap(request: Request, email: str) -> None:
    limit = _env_int("RATE_LIMIT_LOGIN_FAILURES_MAX", 50)
    key = rate_limiter.build_key(_FAILURES_BUCKET, "id", email)
    try:
        client = await rate_limiter._get_client()
        if int(await client.get(key) or 0) < limit or await client.get(_known_network_key(request, email)):
            return
        retry_after = max(1, int(await client.ttl(key)))
    except Exception as exc:
        logger.warning("Falha no Redis para rate limit (%s): %s", _FAILURES_BUCKET, exc)
        if rate_limiter.fail_open:
            return
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Serviço temporariamente indisponível. Tente novamente em instantes.",
        )
    log_audit_event(
        "rate_limit.blocked",
        outcome="blocked",
        actor_email=email,
        request=request,
        details={"bucket": _FAILURES_BUCKET, "scope": "id", "limit": limit},
        level=logging.WARNING,
    )
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Muitas tentativas para esta conta. Aguarde {retry_after}s ou redefina a senha.",
        headers={"Retry-After": str(retry_after)},
    )


async def record_login_failure(email: str) -> None:
    """Conta só senhas erradas. Tentativas já bloqueadas não chegam aqui e não prolongam o bloqueio."""
    try:
        await rate_limiter.hit(
            _FAILURES_BUCKET,
            "id",
            email,
            limit=_env_int("RATE_LIMIT_LOGIN_FAILURES_MAX", 50),
            window_seconds=_env_int("RATE_LIMIT_LOGIN_FAILURES_WINDOW_S", 900),
        )
    except Exception as exc:
        logger.warning("Não foi possível registrar a falha de login: %s", exc)


async def remember_login_network(request: Request, email: str) -> None:
    try:
        client = await rate_limiter._get_client()
        await client.setex(_known_network_key(request, email), _KNOWN_NETWORK_TTL_S, "1")
    except Exception as exc:
        logger.warning("Não foi possível registrar a rede do login: %s", exc)


async def reset_login_limits(request: Request, email: str, *, failures: bool = False) -> None:
    """Zera a contagem deste IP para a conta e, após a troca da senha, também a de falhas da conta."""
    network = client_network(extract_request_meta(request).get("ip"))
    await rate_limiter.reset("login", "ip_id", f"{network}|{email}")
    if failures:
        await rate_limiter.reset(_FAILURES_BUCKET, "id", email)


async def enforce_register_rate_limit(request: Request, email: str | None = None) -> None:
    limit = _env_int("RATE_LIMIT_REGISTER_MAX", 5)
    window_s = _env_int("RATE_LIMIT_REGISTER_WINDOW_S", 3600)
    await rate_limiter.enforce(
        request,
        "register",
        limit=limit,
        window_seconds=window_s,
        identifier=email,
        account_limit=limit,
    )


async def enforce_forgot_password_rate_limit(request: Request, email: str) -> None:
    await rate_limiter.enforce(
        request,
        "forgot_password",
        limit=_env_int("RATE_LIMIT_FORGOT_PASSWORD_MAX", 10),
        window_seconds=_env_int("RATE_LIMIT_FORGOT_PASSWORD_WINDOW_S", 3600),
        identifier=email,
        account_limit=_env_int("RATE_LIMIT_FORGOT_PASSWORD_ACCOUNT_MAX", 3),
        account_scope="id",
    )


async def enforce_reset_password_rate_limit(request: Request) -> None:
    await rate_limiter.enforce(
        request,
        "reset_password",
        limit=_env_int("RATE_LIMIT_RESET_PASSWORD_MAX", 10),
        window_seconds=_env_int("RATE_LIMIT_RESET_PASSWORD_WINDOW_S", 900),
    )


async def enforce_2fa_send_rate_limit(request: Request, user_id: str) -> None:
    await rate_limiter.enforce(
        request,
        "2fa_send",
        limit=_env_int("RATE_LIMIT_2FA_SEND_MAX", 5) * 4,
        window_seconds=_env_int("RATE_LIMIT_2FA_WINDOW_S", 900),
        identifier=user_id,
        account_limit=_env_int("RATE_LIMIT_2FA_SEND_MAX", 5),
        account_scope="id",
    )


async def enforce_2fa_verify_rate_limit(request: Request, user_id: str) -> None:
    """Soma as tentativas de todos os desafios da conta: pedir um novo código não zera a contagem."""
    await rate_limiter.enforce(
        request,
        "2fa_verify",
        limit=_env_int("RATE_LIMIT_2FA_VERIFY_MAX", 10) * 4,
        window_seconds=_env_int("RATE_LIMIT_2FA_WINDOW_S", 900),
        identifier=user_id,
        account_limit=_env_int("RATE_LIMIT_2FA_VERIFY_MAX", 10),
        account_scope="id",
    )


async def enforce_smtp_test_rate_limit(request: Request, user_id: str) -> None:
    await rate_limiter.enforce(
        request, "smtp_test", limit=5, window_seconds=300, identifier=user_id, account_limit=5
    )


async def enforce_profile_password_rate_limit(request: Request, user_id: str) -> None:
    limit = _env_int("RATE_LIMIT_PROFILE_PASSWORD_MAX", 5)
    window_s = _env_int("RATE_LIMIT_PROFILE_PASSWORD_WINDOW_S", 900)
    await rate_limiter.enforce(
        request,
        "profile_password",
        limit=limit,
        window_seconds=window_s,
        identifier=user_id,
        account_limit=limit,
    )


async def enforce_upload_rate_limit(request: Request, user_id: str) -> None:
    limit = _env_int("RATE_LIMIT_UPLOAD_MAX", 10)
    window_s = _env_int("RATE_LIMIT_UPLOAD_WINDOW_S", 900)
    await rate_limiter.enforce(
        request,
        "logo_upload",
        limit=limit,
        window_seconds=window_s,
        identifier=user_id,
        account_limit=limit,
    )


async def enforce_pdf_rate_limit(request: Request, user_id: str) -> None:
    limit = _env_int("RATE_LIMIT_PDF_MAX", 20)
    window_s = _env_int("RATE_LIMIT_PDF_WINDOW_S", 600)
    await rate_limiter.enforce(
        request,
        "pdf_export",
        limit=limit,
        window_seconds=window_s,
        identifier=user_id,
        account_limit=limit,
    )


async def enforce_project_write_rate_limit(request: Request, user_id: str) -> None:
    limit = _env_int("RATE_LIMIT_PROJECT_WRITE_MAX", 30)
    window_s = _env_int("RATE_LIMIT_PROJECT_WRITE_WINDOW_S", 600)
    await rate_limiter.enforce(
        request,
        "project_write",
        limit=limit,
        window_seconds=window_s,
        identifier=user_id,
        account_limit=limit,
    )
