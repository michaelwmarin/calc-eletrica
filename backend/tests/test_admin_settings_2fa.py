from __future__ import annotations

import io
import json
import logging
import re
import smtplib
import ssl
from datetime import datetime, timezone
from types import SimpleNamespace

import httpx
import pyotp
import pytest
from fastapi.testclient import TestClient

from app.api import deps
from app.api.v1 import admin, auth
from app.api.v1 import twofa as twofa_routes
from app.core.audit import AUDIT_LOGGER_NAME, _JsonAuditFormatter
from app.core.config import settings
from app.core.crypto import _fernet, decrypt_secret, encrypt_secret
from app.core.database import get_db
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password, verify_password
from app.main import app
from app.models.legal_settings import LegalSettings
from app.models.system_settings import default_settings
from app.services import mailer, twofa
from app.services.logo_storage import get_user_logo_path

PASSWORD = "SenhaForte123"
PASSWORD_HASH = hash_password(PASSWORD)
SMTP = {"smtp_host": "smtp.exemplo.com", "smtp_from": "calc@exemplo.com", "smtp_user": "calc"}
DISABLED = "Autenticação em dois fatores desativada pelo administrador."


class _Redis:
    def __init__(self) -> None:
        self.data: dict = {}

    async def eval(self, _script, _n, key, ttl):
        self.data[key] = self.data.get(key, 0) + 1
        return [self.data[key], ttl]

    async def setex(self, key, _ttl, value):
        self.data[key] = value

    async def set(self, key, value, nx=False, ex=None):
        if nx and key in self.data:
            return None
        self.data[key] = value
        return True

    async def get(self, key):
        return self.data.get(key)

    async def getdel(self, key):
        return self.data.pop(key, None)

    async def delete(self, key):
        self.data.pop(key, None)

    async def sadd(self, key, value):
        self.data.setdefault(key, set()).add(value)

    async def smembers(self, key):
        return set(self.data.get(key, set()))

    async def srem(self, key, value):
        self.data.get(key, set()).discard(value)

    async def expire(self, _key, _ttl):
        return True


class _Db:
    def __init__(self, users) -> None:
        self.users = users
        self.config = default_settings()
        self.legal = LegalSettings(id=1)

    async def get(self, model, _id):
        return self.legal if model is LegalSettings else self.config

    async def execute(self, stmt):
        params = stmt.compile().params.values()
        if len(stmt.column_descriptions) == 2:  # listagem: (User, contagem de obras)
            term = next((p.lower() for p in params if isinstance(p, str)), "")
            rows = [(u, 2) for u in self.users if term in u.nome.lower() or term in u.email]
            return SimpleNamespace(all=lambda: rows)
        if "count(" in str(stmt):
            return SimpleNamespace(scalar_one=lambda: 2)
        found = next((u for u in self.users if u.id in params or u.email in params), None)
        return SimpleNamespace(scalar_one_or_none=lambda: found, scalar_one=lambda: found)

    async def delete(self, user):
        self.users.remove(user)

    def add(self, _row):
        return None

    async def commit(self):
        return None


def _user(uid: str, role: str) -> SimpleNamespace:
    return SimpleNamespace(
        id=uid,
        nome=uid.title(),
        email=f"{uid}@exemplo.com",
        role=role,
        is_active=True,
        created_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
        password_hash=PASSWORD_HASH,
        rt_nome=None,
        rt_registro=None,
        twofa_enabled=False,
        twofa_totp_secret_enc=None,
    )


@pytest.fixture
def ctx(monkeypatch):
    redis = _Redis()
    users = {"chefe": _user("chefe", "admin"), "ana": _user("ana", "user")}
    db = _Db(list(users.values()))
    sent = []

    async def fake_send(smtp, to, subject, body):
        sent.append(SimpleNamespace(smtp=smtp, to=to, body=body))

    for module in (admin, auth, deps, twofa_routes):
        monkeypatch.setattr(module, "redis_client", redis)
    for module in (admin, twofa):
        monkeypatch.setattr(module, "send_email", fake_send)
    monkeypatch.setattr(rate_limiter, "_client", redis)
    monkeypatch.setattr(settings, "SMTP_HOST", "")

    logs = io.StringIO()
    handler = logging.StreamHandler(logs)
    handler.setFormatter(_JsonAuditFormatter())
    audit_logger = logging.getLogger(AUDIT_LOGGER_NAME)
    monkeypatch.setattr(audit_logger, "level", logging.INFO)
    loggers = (audit_logger, logging.getLogger())
    for item in loggers:
        item.addHandler(handler)
    app.dependency_overrides[get_db] = lambda: db

    def client(uid: str | None = None) -> TestClient:
        # https: os cookies de sessão são Secure
        c = TestClient(app, base_url="https://testserver")
        if uid:
            redis.data[f"session:s-{uid}"] = uid
            redis.data.setdefault(f"user_sessions:{uid}", set()).add(f"s-{uid}")
            c.cookies.set("session_id", f"s-{uid}")
            c.cookies.set("csrf_token", "csrf")
            c.headers["X-CSRF-Token"] = "csrf"
        return c

    yield SimpleNamespace(client=client, redis=redis, db=db, users=users, sent=sent, logs=logs, monkeypatch=monkeypatch)
    app.dependency_overrides.pop(get_db)
    for item in loggers:
        item.removeHandler(handler)


def _login(client, uid="ana"):
    return client.post("/v1/auth/login", json={"email": f"{uid}@exemplo.com", "password": PASSWORD})


def _verify(client, challenge, code):
    return client.post("/v1/auth/verify-2fa", json={"challenge_token": challenge["challenge_token"], "code": code})


def _enable_totp(ctx, uid="ana") -> str:
    """Ativa pelo fluxo real e libera o código usado na confirmação."""
    client = ctx.client(uid)
    setup = client.post("/v1/profile/2fa/setup").json()
    assert setup["qr_code"].startswith("data:image/svg+xml")
    code = pyotp.TOTP(setup["secret"]).now()
    assert client.post("/v1/profile/2fa/confirm", json={"code": code}).json() == {"active": True}
    for key in [k for k in ctx.redis.data if k.startswith("2fa_used:")]:
        del ctx.redis.data[key]
    return setup["secret"]


# --- Painel ---


def test_configuracoes_bloqueadas_para_anonimo_usuario_comum_e_sem_csrf(ctx) -> None:
    routes = [("GET", ""), ("PUT", ""), ("POST", "/test-smtp")]
    for method, path in routes:
        assert ctx.client().request(method, f"/v1/admin/settings{path}", json={}).status_code in (401, 403)
        assert ctx.client("ana").request(method, f"/v1/admin/settings{path}", json={}).status_code == 403

    chefe = ctx.client("chefe")
    assert chefe.get("/v1/admin/settings").status_code == 200
    del chefe.headers["X-CSRF-Token"]
    assert chefe.put("/v1/admin/settings", json={}).status_code == 403
    assert chefe.post("/v1/admin/settings/test-smtp").status_code == 403


def test_is_admin_depende_do_papel_e_nao_do_email(ctx) -> None:
    ctx.users["ana"].email = "admin@calceletrica.com"
    assert ctx.client("ana").get("/v1/auth/me").json()["is_admin"] is False
    assert ctx.client("ana").get("/v1/admin/settings").status_code == 403
    assert ctx.client("chefe").get("/v1/auth/me").json()["is_admin"] is True


def test_segredos_criptografados_mascarados_e_mantidos(ctx) -> None:
    chefe = ctx.client("chefe")
    secrets = {"smtp_password": "senha-smtp-1", "twofa_api_token": "token-api-1"}
    resp = chefe.put("/v1/admin/settings", json={**SMTP, **secrets, "twofa_api_url": "https://api.exemplo.com/2fa"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["has_smtp_password"] and body["has_twofa_api_token"]
    assert not {"smtp_password", "twofa_api_token", "smtp_password_enc", "twofa_api_token_enc"} & body.keys()

    row = ctx.db.config
    assert decrypt_secret(row.smtp_password_enc) == "senha-smtp-1"
    assert decrypt_secret(row.twofa_api_token_enc) == "token-api-1"
    everything = resp.text + chefe.get("/v1/admin/settings").text + row.smtp_password_enc + row.twofa_api_token_enc
    everything += ctx.logs.getvalue()
    assert "admin.settings_updated" in everything
    for secret in secrets.values():
        assert secret not in everything

    # Vazio ou omitido mantém o segredo; sem usuário, a senha perde o uso e é apagada
    chefe.put("/v1/admin/settings", json={"smtp_password": "", "smtp_port": 465})
    assert decrypt_secret(row.smtp_password_enc) == "senha-smtp-1"
    assert (row.smtp_port, row.smtp_host) == (465, SMTP["smtp_host"])
    assert chefe.put("/v1/admin/settings", json={"smtp_user": ""}).json()["has_smtp_password"] is False


def test_segredo_ilegivel_apos_troca_da_secret_key(monkeypatch) -> None:
    saved = encrypt_secret("valor")
    assert decrypt_secret(saved) == "valor"
    monkeypatch.setattr(settings, "SECRET_KEY", "z" * 40)
    _fernet.cache_clear()
    try:
        assert decrypt_secret(saved) is None
    finally:
        _fernet.cache_clear()


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"smtp_host": "http://smtp.exemplo.com"}, 422),
        ({"smtp_from": "sem-arroba"}, 422),
        ({"smtp_from": "a@b.com\r\nBcc: x@y.com"}, 422),
        ({"app_public_url": "https://calc.exemplo.com/x"}, 422),
        ({"twofa_api_url": "http://api.exemplo.com"}, 422),
        ({"twofa_provider": "sms"}, 422),
        ({"desconhecido": 1}, 422),
        ({"smtp_host": "smtp.exemplo.com"}, 400),
        ({"twofa_enabled": True, "twofa_provider": "email"}, 400),
        ({"twofa_enabled": True, "twofa_provider": "webhook_api"}, 400),
    ],
)
def test_configuracoes_invalidas_sao_recusadas(ctx, payload, expected) -> None:
    assert ctx.client("chefe").put("/v1/admin/settings", json=payload).status_code == expected


def test_teste_de_smtp_envia_ao_admin_e_explica_erros(ctx) -> None:
    chefe = ctx.client("chefe")
    assert chefe.post("/v1/admin/settings/test-smtp").status_code == 400
    chefe.put("/v1/admin/settings", json={**SMTP, "smtp_password": "senha-smtp-1"})
    assert chefe.post("/v1/admin/settings/test-smtp").status_code == 200
    assert (ctx.sent[0].to, ctx.sent[0].smtp.password) == ("chefe@exemplo.com", "senha-smtp-1")
    assert "senha-smtp-1" not in repr(ctx.sent[0].smtp)

    async def broken(*_args):
        raise smtplib.SMTPAuthenticationError(535, b"detalhe interno do servidor")

    ctx.monkeypatch.setattr(admin, "send_email", broken)
    resp = chefe.post("/v1/admin/settings/test-smtp")
    assert resp.status_code == 502
    assert resp.json()["detail"] == "O servidor SMTP recusou o usuário ou a senha."

    for exc, text in ((TimeoutError(), "conectar"), (ssl.SSLError(), "TLS"), (smtplib.SMTPServerDisconnected(), "interrompeu")):
        assert text in mailer.describe_smtp_error(exc)


def test_capabilities_publico_e_sem_dados_sensiveis(ctx) -> None:
    public = ctx.client()
    legal = {"operator_name": "", "contact_email": "", "contact_url": "", "document": "", "version": settings.LEGAL_VERSION}
    assert public.get("/v1/auth/capabilities").json() == {
        "legal": legal,
        "smtp_configured": False,
        "twofa_enabled": False,
        "public_registration_enabled": False,
    }

    ctx.db.config.smtp_host = "smtp.exemplo.com"
    assert public.get("/v1/auth/capabilities").json()["smtp_configured"] is False  # falta o remetente
    ctx.db.config.smtp_from = "calc@exemplo.com"
    ctx.db.config.twofa_enabled = True
    assert public.get("/v1/auth/capabilities").json() == {
        "legal": legal,
        "smtp_configured": True,
        "twofa_enabled": True,
        "public_registration_enabled": False,
    }

    ctx.db.config = default_settings()
    ctx.monkeypatch.setattr(settings, "SMTP_HOST", "smtp.env.com")
    ctx.monkeypatch.setattr(settings, "SMTP_FROM", "calc@env.com")
    assert public.get("/v1/auth/capabilities").json()["smtp_configured"] is True


# --- Usuários ---

USER_ROUTES = [
    ("POST", "reset-password-link", None),
    ("POST", "set-password", {"new_password": "OutraSenha123"}),
    ("PATCH", "status", {"is_active": False}),
    ("POST", "reset-2fa", None),
    ("DELETE", "", None),
]


def test_usuarios_exigem_admin_e_csrf(ctx) -> None:
    ana, chefe = ctx.client("ana"), ctx.client("chefe")
    assert ana.get("/v1/admin/users").status_code == 403
    del chefe.headers["X-CSRF-Token"]
    for method, path, body in USER_ROUTES:
        assert ana.request(method, f"/v1/admin/users/chefe/{path}".rstrip("/"), json=body).status_code == 403
        assert chefe.request(method, f"/v1/admin/users/ana/{path}".rstrip("/"), json=body).status_code == 403
    assert ctx.users["ana"].is_active and ctx.users["ana"].password_hash == PASSWORD_HASH


def test_listagem_busca_e_nao_vaza_segredos(ctx) -> None:
    ctx.users["ana"].twofa_enabled = True
    ctx.users["ana"].twofa_totp_secret_enc = "segredo-cifrado"
    chefe = ctx.client("chefe")
    resp = chefe.get("/v1/admin/users")
    assert {u["email"] for u in resp.json()} == {"ana@exemplo.com", "chefe@exemplo.com"}
    fields = {"id", "name", "email", "role", "is_active", "twofa_enabled", "projects_count", "created_at"}
    assert all(set(u) == fields for u in resp.json())
    assert "argon2" not in resp.text and "segredo-cifrado" not in resp.text

    (ana,) = chefe.post("/v1/admin/users/search", json={"q": " ANA@ "}).json()
    assert (ana["name"], ana["twofa_enabled"], ana["projects_count"]) == ("Ana", True, 2)
    assert "ANA@" not in ctx.logs.getvalue()


def test_admin_gera_link_que_redefine_a_senha(ctx) -> None:
    ctx.db.config.app_public_url = "https://calc.exemplo.com"
    chefe = ctx.client("chefe")
    link = chefe.post("/v1/admin/users/ana/reset-password-link").json()["reset_link"]
    prefix = "https://calc.exemplo.com/redefinir-senha?token="
    assert link.startswith(prefix)
    token = link.removeprefix(prefix)
    assert token not in repr(ctx.redis.data)
    logs = ctx.logs.getvalue()
    assert "admin.user_reset_link_generated" in logs and token not in logs

    payload = {"token": token, "new_password": "OutraSenha123"}
    assert ctx.client().post("/v1/auth/reset-password", json=payload).status_code == 200
    assert verify_password("OutraSenha123", ctx.users["ana"].password_hash)
    assert ctx.client().post("/v1/auth/reset-password", json=payload).status_code == 400

    ctx.users["ana"].is_active = False
    assert chefe.post("/v1/admin/users/ana/reset-password-link").status_code == 400
    assert chefe.post("/v1/admin/users/nada/reset-password-link").status_code == 404


def test_admin_define_senha_e_encerra_sessoes(ctx) -> None:
    ctx.db.config.app_public_url = "https://calc.exemplo.com"
    ana, chefe = ctx.client("ana"), ctx.client("chefe")
    token = chefe.post("/v1/admin/users/ana/reset-password-link").json()["reset_link"].split("token=")[1]
    for weak in ("curta", " " * 10, "x" * 129):
        assert chefe.post("/v1/admin/users/ana/set-password", json={"new_password": weak}).status_code == 422
    assert ana.get("/v1/auth/me").status_code == 200

    assert chefe.post("/v1/admin/users/ana/set-password", json={"new_password": "OutraSenha123"}).status_code == 200
    assert verify_password("OutraSenha123", ctx.users["ana"].password_hash)
    assert ana.get("/v1/auth/me").status_code == 401
    assert chefe.get("/v1/auth/me").status_code == 200
    # O link pendente também deixa de valer
    payload = {"token": token, "new_password": "SenhaDoLink123"}
    assert ctx.client().post("/v1/auth/reset-password", json=payload).status_code == 400
    logs = ctx.logs.getvalue()
    assert "admin.user_password_changed" in logs and "OutraSenha123" not in logs


def test_admin_reseta_2fa(ctx) -> None:
    ctx.db.config.twofa_enabled = True
    _enable_totp(ctx)
    assert _login(ctx.client()).json()["requires_2fa"] is True
    assert ctx.client("chefe").post("/v1/admin/users/ana/reset-2fa").json()["twofa_enabled"] is False
    assert ctx.users["ana"].twofa_totp_secret_enc is None
    assert "session_id" in _login(ctx.client()).cookies
    assert "admin.user_2fa_reset" in ctx.logs.getvalue()


def test_status_da_conta_e_bloqueio_de_autodesativacao(ctx) -> None:
    ana, chefe = ctx.client("ana"), ctx.client("chefe")
    assert chefe.patch("/v1/admin/users/ana/status", json={"is_active": False}).json()["is_active"] is False
    assert ana.get("/v1/auth/me").status_code == 401
    assert _login(ctx.client()).status_code == 401
    assert chefe.patch("/v1/admin/users/ana/status", json={"is_active": True}).status_code == 200
    assert "session_id" in _login(ctx.client()).cookies
    assert "admin.user_status_changed" in ctx.logs.getvalue()

    # Na própria conta, o painel não pode contornar a senha atual exigida em Minha conta
    for method, path, body in USER_ROUTES:
        assert chefe.request(method, f"/v1/admin/users/chefe/{path}".rstrip("/"), json=body).status_code == 400
    assert ctx.users["chefe"] in ctx.db.users
    assert ctx.users["chefe"].is_active and ctx.users["chefe"].password_hash == PASSWORD_HASH


def test_admin_exclui_usuario_e_limpa_os_dados(ctx, tmp_path) -> None:
    ctx.monkeypatch.setenv("LOGOS_DIR", str(tmp_path))
    ctx.db.config.app_public_url = "https://calc.exemplo.com"
    logo = get_user_logo_path("ana")
    logo.write_bytes(b"png")
    ana, chefe = ctx.client("ana"), ctx.client("chefe")
    chefe.post("/v1/admin/users/ana/reset-password-link")

    assert chefe.delete("/v1/admin/users/ana").status_code == 204
    assert [u.id for u in ctx.db.users] == ["chefe"]
    assert not logo.exists()
    assert not [k for k in ctx.redis.data if k.startswith("pwd_reset") or k == "session:s-ana"]
    assert ana.get("/v1/auth/me").status_code == 401
    assert _login(ctx.client()).status_code == 401
    assert chefe.delete("/v1/admin/users/ana").status_code == 404
    logs = ctx.logs.getvalue()
    assert "admin.user_deleted" in logs and '"deleted_projects": 2' in logs


def test_falha_na_limpeza_nao_desfaz_a_exclusao(ctx) -> None:
    def broken(_user_id):
        raise PermissionError

    ctx.monkeypatch.setattr(admin, "delete_user_logo", broken)
    assert ctx.client("chefe").delete("/v1/admin/users/ana").status_code == 204
    assert "Limpeza incompleta" in ctx.logs.getvalue()


# --- 2FA ---


def test_2fa_desligado_bloqueia_rotas_e_login_nao_exige_codigo(ctx) -> None:
    ana = ctx.client("ana")
    calls = [("GET", "", None), ("POST", "/setup", None), ("POST", "/confirm", {"code": "123456"}), ("POST", "/disable", {"password": "x"})]
    for method, path, body in calls:
        resp = ana.request(method, f"/v1/profile/2fa{path}", json=body)
        assert (resp.status_code, resp.json()["detail"]) == (403, DISABLED)

    ctx.db.config.twofa_enabled = True
    _enable_totp(ctx)
    ctx.db.config.twofa_enabled = False
    resp = _login(ctx.client())
    assert resp.json()["email"] == "ana@exemplo.com"
    assert "requires_2fa" not in resp.json() and "session_id" in resp.cookies


def test_login_totp_completo_uso_unico_e_desativacao(ctx) -> None:
    ctx.db.config.twofa_enabled = True
    assert "session_id" in _login(ctx.client()).cookies  # ainda não ativou
    secret = _enable_totp(ctx)
    assert secret not in ctx.users["ana"].twofa_totp_secret_enc
    assert secret not in repr(ctx.redis.data)

    client = ctx.client()
    resp = _login(client)
    challenge = resp.json()
    assert (challenge["requires_2fa"], challenge["method"]) == (True, "totp")
    assert not resp.cookies
    assert challenge["challenge_token"] not in repr(ctx.redis.data)
    assert client.get("/v1/auth/me").status_code == 401

    code = pyotp.TOTP(secret).now()
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    assert _verify(client, challenge, wrong).status_code == 400
    ok = _verify(client, challenge, code)
    assert ok.status_code == 200 and "session_id" in ok.cookies
    assert client.get("/v1/auth/me").json()["email"] == "ana@exemplo.com"

    assert _verify(client, challenge, code).status_code == 401  # desafio encerrado
    again = _login(ctx.client()).json()
    assert _verify(ctx.client(), again, code).status_code == 400  # código já usado

    ana = ctx.client("ana")
    assert ana.post("/v1/profile/2fa/setup").status_code == 409
    assert ana.post("/v1/profile/2fa/disable", json={"password": "errada"}).status_code == 400
    assert ana.post("/v1/profile/2fa/disable", json={"password": PASSWORD}).json() == {"active": False}
    assert ctx.users["ana"].twofa_totp_secret_enc is None
    assert "session_id" in _login(ctx.client()).cookies
    assert secret not in ctx.logs.getvalue() and code not in ctx.logs.getvalue()


def test_2fa_por_email_e_limite_de_tentativas(ctx) -> None:
    config = ctx.db.config
    config.smtp_host, config.smtp_from = SMTP["smtp_host"], SMTP["smtp_from"]
    config.twofa_enabled, config.twofa_provider = True, "email"
    ctx.users["ana"].twofa_enabled = True

    challenge = _login(ctx.client()).json()
    code = re.search(r"\b\d{6}\b", ctx.sent[-1].body).group()
    assert ctx.sent[-1].to == "ana@exemplo.com"
    assert f'"{code}"' not in json.dumps(ctx.redis.data, default=str)
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    for _ in range(twofa.MAX_ATTEMPTS):
        assert _verify(ctx.client(), challenge, wrong).status_code == 400
    assert _verify(ctx.client(), challenge, code).status_code == 401  # bloqueado mesmo com o código certo

    # Um novo desafio não zera o limite da conta (10 tentativas)
    challenge = _login(ctx.client()).json()
    codes = [_verify(ctx.client(), challenge, wrong).status_code for _ in range(5)]
    assert codes == [400] * 5
    challenge = _login(ctx.client()).json()
    code = re.search(r"\b\d{6}\b", ctx.sent[-1].body).group()
    assert _verify(ctx.client(), challenge, code).status_code == 429


def test_2fa_por_webhook_envia_token_e_falha_fechado(ctx) -> None:
    calls = []
    status = {"code": 200}

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(status["code"])

    real_client = httpx.AsyncClient
    ctx.monkeypatch.setattr(
        twofa.httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw)
    )
    ctx.client("chefe").put(
        "/v1/admin/settings",
        json={
            "twofa_enabled": True,
            "twofa_provider": "webhook_api",
            "twofa_api_url": "https://api.exemplo.com/2fa",
            "twofa_api_token": "token-api-1",
        },
    )
    ana = ctx.client("ana")
    assert ana.post("/v1/profile/2fa/setup").json() == {"method": "webhook_api"}
    assert ana.post("/v1/profile/2fa/confirm", json={"code": json.loads(calls[0].content)["code"]}).status_code == 200

    client = ctx.client()
    challenge = _login(client).json()
    body = json.loads(calls[1].content)
    assert str(calls[1].url) == "https://api.exemplo.com/2fa"
    assert calls[1].headers["authorization"] == "Bearer token-api-1"
    assert (body["email"], body["expires_in"]) == ("ana@exemplo.com", 300)
    assert "session_id" in _verify(client, challenge, body["code"]).cookies

    for code in (500, 302):
        status["code"] = code
        resp = _login(ctx.client())
        assert resp.status_code == 503 and not resp.cookies
    assert "token-api-1" not in ctx.logs.getvalue()


def test_exigencia_para_administradores(ctx) -> None:
    config = ctx.db.config
    config.twofa_enabled = config.twofa_enforce_admin = True
    # TOTP: entra, mas só usa o painel depois de cadastrar o aplicativo
    assert "session_id" in _login(ctx.client(), "chefe").cookies
    assert ctx.client("chefe").get("/v1/admin/settings").status_code == 403
    _enable_totp(ctx, "chefe")
    assert ctx.client("chefe").get("/v1/admin/settings").status_code == 200
    assert ctx.client("chefe").post("/v1/profile/2fa/disable", json={"password": PASSWORD}).status_code == 403

    # E-mail: exigido no login mesmo sem ativação; usuário comum não é afetado
    config.smtp_host, config.smtp_from, config.twofa_provider = SMTP["smtp_host"], SMTP["smtp_from"], "email"
    ctx.users["chefe"].twofa_enabled = False
    assert _login(ctx.client(), "chefe").json()["requires_2fa"] is True
    assert "session_id" in _login(ctx.client()).cookies


def test_verify_2fa_bloqueia_origem_externa_e_desafio_desconhecido(ctx) -> None:
    challenge = {"challenge_token": "x" * 43}
    assert _verify(ctx.client(), challenge, "123456").status_code == 401
    assert _verify(ctx.client(), challenge, "12ab56").status_code == 422
    resp = ctx.client().post(
        "/v1/auth/verify-2fa", json={**challenge, "code": "123456"}, headers={"Origin": "https://atacante.exemplo.net"}
    )
    assert resp.status_code == 403
