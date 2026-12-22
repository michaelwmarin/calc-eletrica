import hashlib
import hmac
import json
import logging
import secrets
import time
from typing import Any

import httpx
import pyotp

from app.core.config import settings
from app.core.crypto import decrypt_secret
from app.models.system_settings import SystemSettings
from app.models.user import User
from app.services.mailer import send_email
from app.services.system_settings import get_smtp_config

logger = logging.getLogger("calceletrica.security")

CODE_TTL_SECONDS = 300
MAX_ATTEMPTS = 5
TOTP = "totp"
_ISSUER = "CalcElétrica"


class DeliveryError(Exception):
    pass


def active_method(config: SystemSettings, user: User) -> str | None:
    """Método exigido no login deste usuário, ou None quando não há segundo fator."""
    if not config.twofa_enabled:
        return None
    if config.twofa_provider == TOTP:
        # Sem o aplicativo configurado não há como conferir um código: require_admin trata a exigência.
        return TOTP if user.twofa_enabled and user.twofa_totp_secret_enc else None
    forced = config.twofa_enforce_admin and user.role == "admin"
    return config.twofa_provider if user.twofa_enabled or forced else None


def _hash_code(code: str) -> str:
    # HMAC: um SHA-256 puro de 6 dígitos seria revertido por tentativa.
    return hmac.new(settings.SECRET_KEY.encode(), f"2fa:{code}".encode(), hashlib.sha256).hexdigest()


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def deliver_code(config: SystemSettings, user: User) -> str:
    """Envia um código de 6 dígitos pelo provedor configurado e retorna o hash dele."""
    code = f"{secrets.randbelow(1_000_000):06d}"
    try:
        if config.twofa_provider == "email":
            smtp = get_smtp_config(config)
            if not smtp:
                raise DeliveryError("SMTP não configurado")
            await send_email(
                smtp,
                user.email,
                "Código de verificação do CalcElétrica",
                f"Seu código de verificação é {code}.\n\n"
                f"Ele vale por {CODE_TTL_SECONDS // 60} minutos. "
                "Se você não tentou entrar no CalcElétrica, troque sua senha.\n",
            )
        else:
            token = decrypt_secret(config.twofa_api_token_enc)
            if not config.twofa_api_url or not token:
                raise DeliveryError("API externa não configurada")
            async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
                response = await client.post(
                    config.twofa_api_url,
                    headers={"Authorization": f"Bearer {token}"},
                    json={
                        "email": user.email,
                        "name": user.nome,
                        "code": code,
                        "expires_in": CODE_TTL_SECONDS,
                    },
                )
            if not response.is_success:
                raise DeliveryError(f"HTTP {response.status_code}")
    except Exception as exc:
        reason = str(exc) if isinstance(exc, DeliveryError) else type(exc).__name__
        logger.error("Falha ao enviar código 2FA do usuário %s: %s", user.id, reason)
        raise DeliveryError(reason) from exc
    return _hash_code(code)


async def verify_totp(redis: Any, user_id: str, secret: str, code: str) -> bool:
    """Aceita o intervalo atual e os vizinhos. Cada código vale uma única vez."""
    totp = pyotp.TOTP(secret)
    step = int(time.time()) // totp.interval
    for candidate in (step, step - 1, step + 1):
        if hmac.compare_digest(totp.generate_otp(candidate), code):
            return bool(await redis.set(f"2fa_used:{user_id}:{candidate}", "1", nx=True, ex=totp.interval * 4))
    return False


async def verify_code(redis: Any, user_id: str, entry: dict, secret_enc: str | None, code: str) -> bool:
    if entry["method"] == TOTP:
        secret = decrypt_secret(secret_enc)
        return bool(secret) and await verify_totp(redis, user_id, secret, code)
    return hmac.compare_digest(entry["code_hash"], _hash_code(code))


def totp_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=_ISSUER)


# --- Desafio do login ---


def _challenge_key(token: str) -> str:
    return f"2fa_challenge:{hash_token(token)}"


async def create_challenge(redis: Any, user_id: str, method: str, code_hash: str | None) -> str:
    token = secrets.token_urlsafe(32)
    entry = {"user_id": user_id, "method": method, "code_hash": code_hash}
    await redis.setex(_challenge_key(token), CODE_TTL_SECONDS, json.dumps(entry))
    return token


async def get_challenge(redis: Any, token: str) -> dict | None:
    raw = await redis.get(_challenge_key(token))
    return json.loads(raw) if raw else None


async def close_challenge(redis: Any, token: str) -> bool:
    """Apaga o desafio. Só uma requisição recebe True, o que impede abrir duas sessões com o mesmo código."""
    return await redis.getdel(_challenge_key(token)) is not None


# --- Ativação pelo usuário ---


def _setup_key(user_id: str) -> str:
    return f"2fa_setup:{user_id}"


async def save_setup(redis: Any, user_id: str, method: str, *, secret_enc: str | None = None, code_hash: str | None = None) -> None:
    entry = {"method": method, "secret_enc": secret_enc, "code_hash": code_hash}
    await redis.setex(_setup_key(user_id), CODE_TTL_SECONDS, json.dumps(entry))


async def get_setup(redis: Any, user_id: str) -> dict | None:
    raw = await redis.get(_setup_key(user_id))
    return json.loads(raw) if raw else None


async def clear_setup(redis: Any, user_id: str) -> None:
    await redis.delete(_setup_key(user_id))
