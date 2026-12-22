import asyncio
import io
import json
import logging
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.core.audit import AUDIT_LOGGER_NAME, _JsonAuditFormatter, log_audit_event
from app.core.rate_limit import RedisRateLimiter
from app.schemas.electrical import ProjectCreate, ProjectUpdate


class _FakeRedis:
    def __init__(self, clock: list[int], fail: bool = False) -> None:
        self._store: dict[str, tuple[int, int]] = {}
        self._clock = clock
        self._fail = fail
        self.keys_seen: list[str] = []

    async def eval(self, script: str, numkeys: int, key: str, ttl_s: int):
        if self._fail:
            raise ConnectionError("Redis offline simulado")
        self.keys_seen.append(key)
        now = self._clock[0]
        count, exp = self._store.get(key, (0, 0))
        if exp <= now:
            count = 0
            exp = now + int(ttl_s)
        count += 1
        self._store[key] = (count, exp)
        return [count, max(1, exp - now)]

    async def delete(self, key: str) -> None:
        self._store.pop(key, None)


def _fake_request(ip: str = "203.0.113.10", ua: str = "pytest-agent") -> SimpleNamespace:
    return SimpleNamespace(
        headers={"x-real-ip": ip, "user-agent": ua},
        client=SimpleNamespace(host="127.0.0.1"),
        method="POST",
        url=SimpleNamespace(path="/v1/auth/login"),
    )


def test_rate_limiter_bloqueia_e_envia_retry_after() -> None:
    clock = [100]
    fake = _FakeRedis(clock)
    limiter = RedisRateLimiter(redis_client=fake, fail_open=False)
    req = _fake_request()

    async def run() -> None:
        for _ in range(3):
            res = await limiter.enforce(req, "login", limit=3, window_seconds=60)
            assert res.allowed is True
        with pytest.raises(HTTPException) as exc:
            await limiter.enforce(req, "login", limit=3, window_seconds=60)
        assert exc.value.status_code == 429
        assert "Retry-After" in (exc.value.headers or {})

    asyncio.run(run())


def test_rate_limiter_reseta_apos_janela() -> None:
    clock = [100]
    fake = _FakeRedis(clock)
    limiter = RedisRateLimiter(redis_client=fake, fail_open=False)
    req = _fake_request()

    async def run() -> None:
        await limiter.enforce(req, "register", limit=1, window_seconds=30)
        with pytest.raises(HTTPException):
            await limiter.enforce(req, "register", limit=1, window_seconds=30)
        clock[0] = 131
        res = await limiter.enforce(req, "register", limit=1, window_seconds=30)
        assert res.allowed is True

    asyncio.run(run())


def test_rate_limiter_nao_expoe_email_nem_ip_em_texto_plano() -> None:
    fake = _FakeRedis([0])
    limiter = RedisRateLimiter(redis_client=fake, fail_open=False)
    req = _fake_request(ip="198.51.100.7")

    asyncio.run(
        limiter.enforce(
            req,
            "login",
            limit=5,
            window_seconds=60,
            identifier="usuario.secreto@exemplo.com",
        )
    )
    assert fake.keys_seen
    for key in fake.keys_seen:
        assert "usuario.secreto@exemplo.com" not in key
        assert "198.51.100.7" not in key


def test_rate_limiter_fail_open_e_fail_closed() -> None:
    fake_down = _FakeRedis([0], fail=True)
    req = _fake_request()

    open_lim = RedisRateLimiter(redis_client=fake_down, fail_open=True)
    res = asyncio.run(open_lim.enforce(req, "login", limit=5, window_seconds=60))
    assert res.allowed is True

    closed_lim = RedisRateLimiter(redis_client=fake_down, fail_open=False)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(closed_lim.enforce(req, "login", limit=5, window_seconds=60))
    assert exc.value.status_code == 503


def test_audit_log_gera_json_e_mascara_segredos(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUDIT_MASK_EMAIL", "true")
    buf = io.StringIO()
    handler = logging.StreamHandler(buf)
    handler.setFormatter(_JsonAuditFormatter())
    audit_logger = logging.getLogger(AUDIT_LOGGER_NAME)
    audit_logger.addHandler(handler)
    try:
        log_audit_event(
            "auth.login",
            outcome="failure",
            actor_email="cliente@obra.com.br",
            request=_fake_request(ua="X" * 300),
            details={
                "password": "MinhaSenhaSuperSecreta",
                "authorization": "Bearer abc",
                "nested": {"refresh_token": "tok_123", "ok": "visivel"},
            },
        )
    finally:
        audit_logger.removeHandler(handler)

    line = buf.getvalue().strip()
    parsed = json.loads(line)
    assert parsed["event"] == "auth.login"
    assert parsed["outcome"] == "failure"
    assert "cliente@obra.com.br" not in line
    assert parsed["actor_email_hash"]
    assert parsed["details"]["password"] == "[REDACTED]"
    assert parsed["details"]["authorization"] == "[REDACTED]"
    assert parsed["details"]["nested"]["refresh_token"] == "[REDACTED]"
    assert parsed["details"]["nested"]["ok"] == "visivel"
    assert len(parsed["user_agent"]) == 160


def test_schemas_validam_limites_projeto() -> None:
    ok = ProjectCreate(
        nome_obra="Casa Teste",
        tipo_local="residencial",
        sistema="bifasico",
        tensao_nominal=220,
        distancia_entrada_m=20.0,
        cabo_entrada_mm2=25.0,
    )
    assert ok.cabo_entrada_mm2 == 25.0

    with pytest.raises(ValidationError):
        ProjectCreate(nome_obra="A", sistema="bifasico", tensao_nominal=220)
    with pytest.raises(ValidationError):
        ProjectUpdate(distancia_entrada_m=-1.0)
    with pytest.raises(ValidationError):
        ProjectUpdate(distancia_entrada_m=501.0)
    with pytest.raises(ValidationError):
        ProjectUpdate(cabo_entrada_mm2=2.5)
    with pytest.raises(ValidationError):
        ProjectUpdate(cabo_entrada_mm2=300.0)


def test_endpoint_projetos_exige_autenticacao() -> None:
    from app.main import app

    async def run() -> int:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/v1/projects")
            return resp.status_code

    status_code = asyncio.run(run())
    assert status_code in (401, 403, 307)
