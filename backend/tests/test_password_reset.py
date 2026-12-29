from __future__ import annotations

import hashlib
import io
import logging
import re
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api import deps
from app.api.v1 import auth
from app.core.audit import AUDIT_LOGGER_NAME, _JsonAuditFormatter
from app.core.config import DEFAULT_PUBLIC_URL, Settings, settings
from app.core.database import get_db
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password, verify_password
from app.main import app
from app.models.system_settings import default_settings
from app.services import mailer, password_reset
from app.services.system_settings import SmtpConfig

EMAIL = "ana@exemplo.com"
PROXY = {"X-Forwarded-Proto": "https", "X-Forwarded-Host": "calc.exemplo.com", "X-Real-IP": "198.51.100.7"}
GENERIC = {"message": auth.FORGOT_PASSWORD_MESSAGE}


class _Redis:
    def __init__(self) -> None:
        self.data: dict = {}
        self.ttl: dict[str, int] = {}

    async def eval(self, _script, _n, key, ttl):
        self.data[key] = self.data.get(key, 0) + 1
        return [self.data[key], ttl]

    async def setex(self, key, ttl, value):
        self.data[key], self.ttl[key] = value, ttl

    async def get(self, key):
        return self.data.get(key)

    async def getdel(self, key):
        return self.data.pop(key, None)

    async def delete(self, key):
        self.data.pop(key, None)

    async def smembers(self, key):
        return set(self.data.get(key, set()))

    async def srem(self, key, value):
        self.data.get(key, set()).discard(value)


class _Db:
    """Resolve o usuário pelo valor comparado no WHERE (e-mail ou id)."""

    def __init__(self, user) -> None:
        self.user = user
        self.config = default_settings()
        self.commits = 0

    async def get(self, _model, _id):
        return self.config

    async def execute(self, stmt):
        params = stmt.compile().params.values()
        found = self.user if self.user.email in params or self.user.id in params else None
        if found and "is_active IS" in str(stmt) and not found.is_active:
            found = None
        return SimpleNamespace(scalar_one_or_none=lambda: found)

    async def commit(self):
        self.commits += 1


@pytest.fixture
def ctx(monkeypatch):
    redis = _Redis()
    user = SimpleNamespace(id="u1", email=EMAIL, is_active=True, password_hash=hash_password("SenhaAntiga1"))
    db = _Db(user)
    sent, servers = [], []

    async def fake_send(smtp, to, subject, body):
        sent.append((to, body))
        servers.append(smtp.host)

    monkeypatch.setattr(auth, "redis_client", redis)
    monkeypatch.setattr(deps, "redis_client", redis)
    monkeypatch.setattr(rate_limiter, "_client", redis)
    monkeypatch.setattr(password_reset, "send_email", fake_send)
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.exemplo.com")
    monkeypatch.setattr(settings, "SMTP_FROM", "calc@exemplo.com")
    monkeypatch.setattr(settings, "PUBLIC_APP_URL", DEFAULT_PUBLIC_URL)

    logs = io.StringIO()
    handler = logging.StreamHandler(logs)
    handler.setFormatter(_JsonAuditFormatter())
    audit_logger = logging.getLogger(AUDIT_LOGGER_NAME)
    monkeypatch.setattr(audit_logger, "level", logging.INFO)
    audit_logger.addHandler(handler)
    logging.getLogger().addHandler(handler)
    app.dependency_overrides[get_db] = lambda: db
    yield SimpleNamespace(client=TestClient(app), redis=redis, user=user, db=db, sent=sent, servers=servers, logs=logs)
    app.dependency_overrides.pop(get_db)
    audit_logger.removeHandler(handler)
    logging.getLogger().removeHandler(handler)


def _forgot(ctx, email=EMAIL, **headers):
    return ctx.client.post("/v1/auth/forgot-password", json={"email": email}, headers={**PROXY, **headers})


def _reset(ctx, token, password="SenhaNova123", **headers):
    return ctx.client.post(
        "/v1/auth/reset-password", json={"token": token, "new_password": password}, headers={**PROXY, **headers}
    )


def _token(ctx) -> str:
    return re.search(r"token=(\S+)", ctx.sent[-1][1]).group(1)


def test_fluxo_completo_uso_unico_e_revoga_sessoes(ctx) -> None:
    ctx.redis.data.update({"session:s1": "u1", "user_sessions:u1": {"s1"}})
    assert _forgot(ctx, email="  ANA@exemplo.com ").json() == GENERIC
    to, body = ctx.sent[0]
    token = _token(ctx)
    assert to == EMAIL
    assert f"https://calc.exemplo.com/redefinir-senha?token={token}" in body

    key = f"pwd_reset:{hashlib.sha256(token.encode()).hexdigest()}"
    assert ctx.redis.data[key] == "u1"
    assert ctx.redis.ttl[key] == settings.RESET_TOKEN_EXPIRE_MINUTES * 60
    assert token not in repr(ctx.redis.data)

    assert _reset(ctx, token).status_code == 200
    assert verify_password("SenhaNova123", ctx.user.password_hash)
    assert ctx.db.commits == 1
    assert key not in ctx.redis.data
    assert "session:s1" not in ctx.redis.data

    again = _reset(ctx, token, "OutraSenha123")
    assert again.status_code == 400
    assert "inválido ou expirado" in again.json()["detail"]
    assert verify_password("SenhaNova123", ctx.user.password_hash)

    logs = ctx.logs.getvalue()
    assert "auth.password_reset_requested" in logs and "auth.password_reset_completed" in logs
    for secret in (token, key, "SenhaNova123", EMAIL):
        assert secret not in logs


def test_resposta_nao_revela_se_a_conta_existe(ctx) -> None:
    existing = _forgot(ctx)
    missing = _forgot(ctx, email="ninguem@exemplo.com")
    ctx.user.is_active = False
    inactive = _forgot(ctx)
    assert [r.status_code for r in (existing, missing, inactive)] == [200, 200, 200]
    assert existing.json() == missing.json() == inactive.json() == GENERIC
    assert len(ctx.sent) == 1


def test_falha_no_envio_nao_altera_a_resposta_e_sem_smtp_retorna_503(ctx, monkeypatch) -> None:
    async def broken(*_args):
        raise OSError(f"falha ao entregar para {EMAIL}")

    monkeypatch.setattr(password_reset, "send_email", broken)
    assert _forgot(ctx).json() == GENERIC
    assert "OSError" in ctx.logs.getvalue()
    assert EMAIL not in ctx.logs.getvalue()

    monkeypatch.setattr(settings, "SMTP_HOST", "")
    for email in (EMAIL, "ninguem@exemplo.com"):
        resp = _forgot(ctx, email=email)
        assert resp.status_code == 503
        assert resp.json()["detail"] == auth.SMTP_UNAVAILABLE_MESSAGE


def test_smtp_e_endereco_do_painel_tem_prioridade_sobre_o_env(ctx) -> None:
    _forgot(ctx)
    ctx.db.config.smtp_host = "smtp.painel.com"
    ctx.db.config.smtp_from = "Calc <calc@painel.com>"
    ctx.db.config.app_public_url = "https://painel.exemplo.com"
    _forgot(ctx)
    assert ctx.servers == ["smtp.exemplo.com", "smtp.painel.com"]
    assert "https://painel.exemplo.com/redefinir-senha?token=" in ctx.sent[1][1]


def test_novo_pedido_invalida_link_anterior(ctx) -> None:
    _forgot(ctx)
    first = _token(ctx)
    _forgot(ctx)
    assert _reset(ctx, first).status_code == 400
    assert _reset(ctx, _token(ctx)).status_code == 200


def test_senha_fraca_nao_consome_o_token_e_conta_inativa_e_recusada(ctx) -> None:
    _forgot(ctx)
    token = _token(ctx)
    assert _reset(ctx, token, "curta").status_code == 422
    assert _reset(ctx, token, " " * 10).status_code == 422
    ctx.user.is_active = False
    assert _reset(ctx, token).status_code == 400
    assert ctx.db.commits == 0


def test_rate_limit_por_email_entre_ips_e_por_ip(ctx) -> None:
    for i in range(3):
        assert _forgot(ctx, **{"X-Real-IP": f"198.51.100.{i}"}).status_code == 200
    assert _forgot(ctx, **{"X-Real-IP": "198.51.100.99"}).status_code == 429

    codes = [_forgot(ctx, email=f"p{i}@exemplo.com", **{"X-Real-IP": "203.0.113.1"}).status_code for i in range(11)]
    assert codes == [200] * 10 + [429]

    codes = [_reset(ctx, "invalido", **{"X-Real-IP": "203.0.113.2"}).status_code for _ in range(11)]
    assert codes == [400] * 10 + [429]


def test_origem_externa_bloqueada_e_url_publica_prevalece(ctx, monkeypatch) -> None:
    assert _forgot(ctx, Origin="https://atacante.exemplo.net").status_code == 403
    assert _reset(ctx, "x", Origin="https://atacante.exemplo.net").status_code == 403
    assert not ctx.sent

    monkeypatch.setattr(settings, "PUBLIC_APP_URL", "https://oficial.exemplo.com")
    _forgot(ctx, **{"X-Forwarded-Host": "atacante.exemplo.net"})
    assert "https://oficial.exemplo.com/redefinir-senha?token=" in ctx.sent[0][1]
    assert "atacante" not in ctx.sent[0][1]


def test_config_smtp_e_url_publica() -> None:
    base = {
        "APP_ENV": "production",
        "SECRET_KEY": "a" * 40,
        "DATABASE_URL": "postgresql+asyncpg://u:Forte123456@postgres:5432/db",
        "REDIS_URL": "redis://:Forte123@redis:6379/0",
        "PAYMENT_WEBHOOK_SECRET": "b" * 32,
        "ALLOWED_ORIGINS": "",
    }
    ok = Settings(**base, APP_PUBLIC_URL="https://calc.exemplo.com/")
    assert ok.APP_PUBLIC_URL == "https://calc.exemplo.com"
    assert (ok.SMTP_HOST, ok.SMTP_PORT, ok.SMTP_USE_TLS) == ("", 587, True)
    for bad in (
        {"APP_PUBLIC_URL": "http://calc.exemplo.com"},
        {"APP_PUBLIC_URL": "https://calc.exemplo.com/caminho"},
        {"APP_PUBLIC_URL": "https://u@calc.exemplo.com"},
        {"SMTP_HOST": "smtp.exemplo.com"},
    ):
        with pytest.raises(ValidationError):
            Settings(**{**base, **bad})


@pytest.mark.parametrize(
    ("port", "use_tls", "expected"),
    [(587, True, ["SMTP", "starttls", "login", "send"]), (465, True, ["SMTP_SSL", "login", "send"]), (25, False, ["SMTP", "login", "send"])],
)
def test_mailer_usa_tls_conforme_a_porta(monkeypatch, port, use_tls, expected) -> None:
    calls = []

    def server(name):
        class _Server:
            def __init__(self, *_args, **_kwargs):
                calls.append(name)

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return None

            def starttls(self, context):
                calls.append("starttls")

            def login(self, *_args):
                calls.append("login")

            def send_message(self, _message):
                calls.append("send")

        return _Server

    monkeypatch.setattr(mailer.smtplib, "SMTP", server("SMTP"))
    monkeypatch.setattr(mailer.smtplib, "SMTP_SSL", server("SMTP_SSL"))
    config = SmtpConfig(host="h", port=port, user="u", password="p", sender="a@b.com", use_tls=use_tls)
    mailer._send(config, mailer.EmailMessage())
    assert calls == expected
