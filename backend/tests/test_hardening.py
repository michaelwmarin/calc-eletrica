from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import hashlib
import io
import json
import logging
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api.deps import get_current_user
from app.core.audit import AUDIT_LOGGER_NAME, _JsonAuditFormatter
from app.core.config import Settings
from app.core.database import get_db
from app.core.security import generate_reset_token, hash_password, verify_password
from app.main import app
from app.schemas.auth import RegisterRequest
from app.schemas.electrical import CircuitCreate, ProjectCreate
from app.services.logo_storage import LogoValidationError, validate_upload_metadata


def _base_prod_env() -> dict[str, str]:
    return {
        "APP_ENV": "production",
        "DEBUG": "false",
        "SECRET_KEY": "a" * 40,
        "ALLOWED_ORIGINS": "https://app.calceletrica.com.br",
        "DATABASE_URL": "postgresql+asyncpg://appuser:Forte123456!@postgres:5432/calc_eletrica",
        "REDIS_URL": "redis://:SenhaRedisForte123@redis:6379/0",
        "PAYMENT_WEBHOOK_SECRET": "b" * 32,
    }


def test_config_bloqueia_debug_e_segredos_fracos_em_producao() -> None:
    ok = Settings(**_base_prod_env())
    assert ok.DEBUG is False
    assert ok.cors_origins == ["https://app.calceletrica.com.br"]

    # DEBUG=true em produção deve falhar rápido
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "DEBUG": "true"})

    # Wildcard CORS com credenciais deve falhar
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "ALLOWED_ORIGINS": "*"})

    # HTTP sem TLS em produção deve falhar
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "ALLOWED_ORIGINS": "http://app.calceletrica.com.br"})

    # SECRET_KEY curta ou placeholder deve falhar
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "SECRET_KEY": "curta"})
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "SECRET_KEY": "SUBSTITUA_" + "x" * 32})

    # PAYMENT_WEBHOOK_SECRET fraco ou placeholder deve falhar
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "PAYMENT_WEBHOOK_SECRET": "curto"})
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "PAYMENT_WEBHOOK_SECRET": "SUBSTITUA_POR_SEGREDO"})

    # REDIS_URL sem senha em produção deve falhar
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "REDIS_URL": "redis://redis:6379/0"})


def test_docs_redoc_e_openapi_desabilitados_sem_debug() -> None:
    client = TestClient(app)
    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_health_nao_expoe_ambiente_e_envia_headers_seguranca() -> None:
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("referrer-policy") == "strict-origin-when-cross-origin"


def test_rotas_admin_exigem_autenticacao_e_role_admin() -> None:
    client = TestClient(app)
    # Sem autenticação -> 401 (router-level require_admin bloqueia antes)
    assert client.get("/v1/admin/stats").status_code == 401
    assert client.get("/v1/admin/users").status_code == 401
    assert client.patch("/v1/admin/users/u-2/status", json={"is_active": False}).status_code == 401

    # Usuário comum (role="user") -> 403 + evento de auditoria admin.access_denied
    regular_user = SimpleNamespace(
        id="u-regular",
        nome="Usuário Comum",
        email="comum@exemplo.com",
        role="user",
        is_active=True,
    )
    buf = io.StringIO()
    handler = logging.StreamHandler(buf)
    handler.setFormatter(_JsonAuditFormatter())
    audit_logger = logging.getLogger(AUDIT_LOGGER_NAME)
    audit_logger.addHandler(handler)
    app.dependency_overrides[get_current_user] = lambda: regular_user
    try:
        resp = client.get("/v1/admin/stats")
        assert resp.status_code == 403
        assert client.get("/v1/admin/users").status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        audit_logger.removeHandler(handler)

    lines = [json.loads(line) for line in buf.getvalue().splitlines() if line.strip()]
    assert any(ev.get("event") == "admin.access_denied" and ev.get("outcome") == "blocked" for ev in lines)


def test_rota_admin_autoriza_role_admin() -> None:
    admin_user = SimpleNamespace(
        id="u-admin",
        nome="Admin",
        email="admin@exemplo.com",
        role="admin",
        is_active=True,
    )

    class _FakeCountRes:
        def __init__(self, val: int) -> None:
            self._val = val

        def scalar_one(self) -> int:
            return self._val

    class _FakeDb:
        def __init__(self) -> None:
            self._vals = iter([10, 9, 25])

        async def get(self, _model, _id):
            return None

        async def execute(self, _stmt):
            return _FakeCountRes(next(self._vals))

    async def _fake_get_db():
        yield _FakeDb()

    app.dependency_overrides[get_current_user] = lambda: admin_user
    app.dependency_overrides[get_db] = _fake_get_db
    try:
        client = TestClient(app)
        resp = client.get("/v1/admin/stats")
        assert resp.status_code == 200
        assert resp.json() == {"total_users": 10, "active_users": 9, "total_projects": 25}
        assert resp.headers.get("cache-control") == "no-store"
        # Mesmo como admin, PATCH sem CSRF deve ser bloqueado com 403
        assert client.patch("/v1/admin/users/u-2/status", json={"is_active": False}).status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)


def test_csrf_e_origin_protegem_sugerir_comodo_e_rotas_mutaveis() -> None:
    client = TestClient(app)
    # Sem CSRF -> 403
    resp = client.post(
        "/v1/projects/sugerir-comodo",
        json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
    )
    assert resp.status_code == 403

    # Com CSRF válido mas Origin malicioso -> 403
    client.cookies.set("csrf_token", "tok123")
    resp_bad_origin = client.post(
        "/v1/projects/sugerir-comodo",
        json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
        headers={"X-CSRF-Token": "tok123", "Origin": "https://evil.attacker.example"},
    )
    assert resp_bad_origin.status_code == 403

    # Tabelas de referência exige autenticação -> 401
    assert client.get("/v1/projects/tabelas-referencia").status_code == 401


def test_pydantic_bloqueia_mass_assignment_e_valores_invalidos() -> None:
    # Tentativa de injetar role="admin" no cadastro deve ser bloqueada (extra="forbid")
    with pytest.raises(ValidationError):
        RegisterRequest(
            nome="Atacante",
            email="atacante@exemplo.com",
            password="SenhaForte123",
            accepted_terms=True,
            role="admin",  # type: ignore[call-arg]
        )

    # Nome composto apenas por espaços deve falhar
    with pytest.raises(ValidationError):
        RegisterRequest(nome="   ", email="user@exemplo.com", password="SenhaForte123", accepted_terms=True)

    # Senha composta apenas por espaços deve falhar
    with pytest.raises(ValidationError):
        RegisterRequest(nome="Usuario", email="user@exemplo.com", password="        ", accepted_terms=True)

    # NaN / Inf devem falhar em campos numéricos
    with pytest.raises(ValidationError):
        CircuitCreate(
            comodo="Sala",
            nome="TUG",
            tipo="tug",
            potencia_w=float("nan"),
            tensao_v=127,
        )

    with pytest.raises(ValidationError):
        ProjectCreate(nome_obra="   ", sistema="trifasico", tensao_nominal=220)


def test_upload_valida_extensao_e_mime_contra_svg_html() -> None:
    validate_upload_metadata("logo.png", "image/png")
    validate_upload_metadata("foto.JPG", "image/jpeg")
    validate_upload_metadata("marca.webp", "image/webp")

    for fname, mime in [
        ("xss.svg", "image/svg+xml"),
        ("shell.php", "application/x-httpd-php"),
        ("payload.html", "text/html"),
        ("logo.png", "image/svg+xml"),
        ("logo.exe", "image/png"),
    ]:
        with pytest.raises(LogoValidationError):
            validate_upload_metadata(fname, mime)


def test_argon2_e_reset_token_seguros() -> None:
    hashed = hash_password("MinhaSenhaSegura99")
    assert hashed.startswith("$argon2id$")
    assert verify_password("MinhaSenhaSegura99", hashed) is True
    assert verify_password("errada", hashed) is False
    # Hash corrompido não pode gerar exceção 500
    assert verify_password("qualquer", "hash-invalido-nao-argon2") is False

    raw, token_hash, expires_at = generate_reset_token()
    assert len(raw) >= 32
    assert token_hash == hashlib.sha256(raw.encode()).hexdigest()
    assert expires_at > datetime.now(timezone.utc)


def test_rate_limit_upload_e_pdf_bloqueiam_com_429(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import HTTPException
    from app.core.rate_limit import (
        enforce_pdf_rate_limit,
        enforce_upload_rate_limit,
        rate_limiter,
    )

    class _CountingRedis:
        def __init__(self) -> None:
            self.counts: dict[str, int] = {}

        async def eval(self, _script: str, _n: int, key: str, ttl_s: int):
            self.counts[key] = self.counts.get(key, 0) + 1
            return [self.counts[key], ttl_s]

    monkeypatch.setenv("RATE_LIMIT_UPLOAD_MAX", "2")
    monkeypatch.setenv("RATE_LIMIT_PDF_MAX", "2")
    orig_client = rate_limiter._client
    rate_limiter.set_client(_CountingRedis())
    req = SimpleNamespace(
        headers={"x-real-ip": "198.51.100.42", "user-agent": "pytest"},
        client=SimpleNamespace(host="127.0.0.1"),
        method="POST",
        url=SimpleNamespace(path="/v1/profile/logo"),
    )
    try:
        async def run() -> None:
            await enforce_upload_rate_limit(req, "u-1")
            await enforce_upload_rate_limit(req, "u-1")
            with pytest.raises(HTTPException) as exc_up:
                await enforce_upload_rate_limit(req, "u-1")
            assert exc_up.value.status_code == 429

            await enforce_pdf_rate_limit(req, "u-1")
            await enforce_pdf_rate_limit(req, "u-1")
            with pytest.raises(HTTPException) as exc_pdf:
                await enforce_pdf_rate_limit(req, "u-1")
            assert exc_pdf.value.status_code == 429

        asyncio.run(run())
    finally:
        rate_limiter.set_client(orig_client)


def test_config_permite_allowed_origins_vazio_em_producao_com_same_origin() -> None:
    prod_same_origin = Settings(**{**_base_prod_env(), "ALLOWED_ORIGINS": "", "ALLOW_SAME_ORIGIN": "true"})
    assert prod_same_origin.ALLOW_SAME_ORIGIN is True
    assert prod_same_origin.cors_origins == ["https://localhost"]

    # Sem CORS_ORIGINS, sem ALLOWED_ORIGINS e sem ALLOW_SAME_ORIGIN deve falhar rápido
    with pytest.raises(ValidationError):
        Settings(**{**_base_prod_env(), "ALLOWED_ORIGINS": "", "ALLOW_SAME_ORIGIN": "false"})


def test_same_origin_automatico_permite_mesma_origem_e_bloqueia_origem_externa() -> None:
    regular_user = SimpleNamespace(
        id="u-same",
        nome="Eletricista",
        email="eletricista@exemplo.com",
        role="user",
        is_active=True,
    )
    app.dependency_overrides[get_current_user] = lambda: regular_user
    try:
        client = TestClient(app)
        client.cookies.set("csrf_token", "tok-same-origin")

        # 1. Mesma origem via IP/servidor novo (Origin == X-Forwarded-Proto + X-Forwarded-Host)
        same_headers = {
            "X-CSRF-Token": "tok-same-origin",
            "Origin": "https://203.0.113.45",
            "X-Forwarded-Proto": "https",
            "X-Forwarded-Host": "203.0.113.45",
        }
        resp_ok = client.post(
            "/v1/projects/sugerir-comodo",
            json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
            headers=same_headers,
        )
        assert resp_ok.status_code == 200
        assert resp_ok.headers.get("access-control-allow-origin") == "https://203.0.113.45"
        assert resp_ok.headers.get("access-control-allow-credentials") == "true"

        # 2. Normalização de porta padrão (:443) e porta customizada (:8443)
        resp_443 = client.post(
            "/v1/projects/sugerir-comodo",
            json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
            headers={
                "X-CSRF-Token": "tok-same-origin",
                "Origin": "https://novo-host.exemplo.com",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "novo-host.exemplo.com:443",
            },
        )
        assert resp_443.status_code == 200

        resp_port = client.options(
            "/v1/projects/sugerir-comodo",
            headers={
                "Origin": "https://192.168.10.20:8443",
                "Access-Control-Request-Method": "POST",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "192.168.10.20:8443",
            },
        )
        assert resp_port.status_code == 200
        assert resp_port.headers.get("access-control-allow-origin") == "https://192.168.10.20:8443"

        # 3. Origem externa deve ser bloqueada (CSRF 403 e CORS preflight 400)
        resp_ext = client.post(
            "/v1/projects/sugerir-comodo",
            json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
            headers={
                "X-CSRF-Token": "tok-same-origin",
                "Origin": "https://atacante.exemplo.com",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "203.0.113.45",
            },
        )
        assert resp_ext.status_code == 403
        assert "access-control-allow-origin" not in resp_ext.headers

        # 4. Spoofing de subdomínio e downgrade de protocolo devem ser bloqueados
        resp_spoof = client.post(
            "/v1/projects/sugerir-comodo",
            json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
            headers={
                "X-CSRF-Token": "tok-same-origin",
                "Origin": "https://203.0.113.45.evil.com",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "203.0.113.45",
            },
        )
        assert resp_spoof.status_code == 403

        resp_downgrade = client.post(
            "/v1/projects/sugerir-comodo",
            json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
            headers={
                "X-CSRF-Token": "tok-same-origin",
                "Origin": "http://203.0.113.45",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "203.0.113.45",
            },
        )
        assert resp_downgrade.status_code == 403

        resp_preflight_ext = client.options(
            "/v1/projects/sugerir-comodo",
            headers={
                "Origin": "https://atacante.exemplo.com",
                "Access-Control-Request-Method": "POST",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "203.0.113.45",
            },
        )
        assert resp_preflight_ext.status_code == 400
        assert "access-control-allow-origin" not in resp_preflight_ext.headers

        # 5. Domínio extra configurado em CORS_ORIGINS continua permitido
        resp_extra = client.post(
            "/v1/projects/sugerir-comodo",
            json={"area_m2": 12, "perimetro_m": 14, "ambiente": "seco"},
            headers={
                "X-CSRF-Token": "tok-same-origin",
                "Origin": "https://localhost",
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "outro-host.exemplo.com",
            },
        )
        assert resp_extra.status_code == 200
        assert resp_extra.headers.get("access-control-allow-origin") == "https://localhost"
    finally:
        app.dependency_overrides.pop(get_current_user, None)


