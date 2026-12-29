"""Cadastro público controlado e criação de contas pelo administrador."""

import pytest

from app.api.v1 import auth
from app.core.config import Settings, settings
from app.models.user import User
from test_admin_settings_2fa import _login, ctx  # noqa: F401 - fixture

NEW = {"nome": "Bia Souza", "email": "Bia@Exemplo.com", "password": "SenhaForte123"}
CREATE = {"name": " Bia Souza ", "email": "Bia@Exemplo.com", "password": "SenhaForte123"}


@pytest.fixture(autouse=True)
def _record_new_users(ctx):
    ctx.db.add = lambda row: ctx.db.users.append(row) if isinstance(row, User) else None


def _set_panel(ctx, value):
    return ctx.client("chefe").put("/v1/admin/settings", json={"public_registration_enabled": value})


def test_padrao_e_fechado_e_vazio_tambem(monkeypatch) -> None:
    monkeypatch.delenv("ALLOW_PUBLIC_REGISTRATION", raising=False)
    assert Settings(_env_file=None).ALLOW_PUBLIC_REGISTRATION is False
    assert Settings(_env_file=None, ALLOW_PUBLIC_REGISTRATION="").ALLOW_PUBLIC_REGISTRATION is False
    assert Settings(_env_file=None, ALLOW_PUBLIC_REGISTRATION="true").ALLOW_PUBLIC_REGISTRATION is True


def test_cadastro_fechado_recusa_antes_de_validar_os_dados(ctx) -> None:
    anon = ctx.client()
    assert anon.get("/v1/auth/capabilities").json()["public_registration_enabled"] is False
    for body in (NEW, {}):
        resp = anon.post("/v1/auth/register", json=body)
        assert resp.status_code == 403
        assert "cadastro público está desativado" in resp.json()["detail"]
    assert len(ctx.db.users) == 2


@pytest.mark.parametrize(
    ("env", "panel", "allowed"),
    [(False, None, False), (True, None, True), (False, True, True), (True, False, False)],
)
def test_painel_prevalece_sobre_o_env(ctx, monkeypatch, env, panel, allowed) -> None:
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_REGISTRATION", env)
    body = _set_panel(ctx, panel).json()
    assert body["public_registration_enabled"] is panel
    assert body["public_registration_effective"] is allowed
    assert body["public_registration_default"] is env
    assert ctx.client().get("/v1/auth/capabilities").json()["public_registration_enabled"] is allowed


def test_salvar_outra_aba_nao_muda_o_cadastro(ctx) -> None:
    _set_panel(ctx, True)
    ctx.client("chefe").put("/v1/admin/settings", json={"smtp_port": 465})
    assert ctx.db.config.public_registration_enabled is True


@pytest.mark.parametrize("value", ["true", 1])
def test_painel_so_aceita_booleano_ou_nulo(ctx, value) -> None:
    assert _set_panel(ctx, value).status_code == 422


def test_admin_cria_conta_com_o_cadastro_fechado(ctx) -> None:
    chefe = ctx.client("chefe")
    created = chefe.post("/v1/admin/users", json=CREATE)
    assert created.status_code == 201
    assert created.json().items() >= {
        "name": "Bia Souza", "email": "bia@exemplo.com", "role": "user", "is_active": True, "projects_count": 0,
    }.items()
    assert "password" not in created.text
    assert _login(ctx.client(), "bia").status_code == 200
    assert chefe.post("/v1/admin/users", json=CREATE).status_code == 409

    logs = ctx.logs.getvalue()
    assert "admin.user_created" in logs
    assert "bia@exemplo.com" not in logs and CREATE["password"] not in logs


def test_admin_pode_criar_outro_admin(ctx) -> None:
    assert ctx.client("chefe").post("/v1/admin/users", json={**CREATE, "role": "admin"}).json()["role"] == "admin"


@pytest.mark.parametrize("change", [{"role": "root"}, {"name": " "}, {"email": "x"}, {"password": "curta"}, {"extra": 1}])
def test_dados_invalidos_na_criacao(ctx, change) -> None:
    assert ctx.client("chefe").post("/v1/admin/users", json={**CREATE, **change}).status_code == 422


def test_so_admin_com_csrf_cria_contas(ctx) -> None:
    assert ctx.client().post("/v1/admin/users", json=CREATE).status_code in (401, 403)
    assert ctx.client("ana").post("/v1/admin/users", json=CREATE).status_code == 403
    chefe = ctx.client("chefe")
    del chefe.headers["X-CSRF-Token"]
    assert chefe.post("/v1/admin/users", json=CREATE).status_code == 403
    assert len(ctx.db.users) == 2


def test_corrida_no_mesmo_email_responde_409(ctx) -> None:
    from sqlalchemy.exc import IntegrityError

    async def fail():
        raise IntegrityError("INSERT", {}, Exception("Key (email)=(bia@exemplo.com) already exists."))

    async def rollback():
        return None

    ctx.db.commit, ctx.db.rollback = fail, rollback
    assert ctx.client("chefe").post("/v1/admin/users", json=CREATE).status_code == 409
    assert "bia@exemplo.com" not in ctx.logs.getvalue()


def test_mensagem_de_bloqueio_vem_da_dependencia() -> None:
    route = next(r for r in auth.router.routes if r.path == "/v1/auth/register")
    assert auth.require_public_registration in [d.dependency for d in route.dependencies]
