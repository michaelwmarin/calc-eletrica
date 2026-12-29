"""Dados legais: variáveis LEGAL_*, painel, rota pública e aceite dos termos no cadastro."""

import pytest
from pydantic import ValidationError
from test_admin_settings_2fa import _login, ctx  # noqa: F401 - fixture

from app.core.config import Settings, settings
from app.core.legal import DEFAULT_LEGAL_VERSION
from app.models.user import User

NEW = {"nome": "Bia Souza", "email": "bia@exemplo.com", "password": "SenhaForte123", "accepted_terms": True}
EMPTY = dict.fromkeys(
    ("operator_name", "contact_email", "contact_url", "document", "version", "terms_body", "privacy_body"), ""
)


@pytest.fixture
def open_registration(ctx, monkeypatch):
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_REGISTRATION", True)
    ctx.db.add = lambda row: ctx.db.users.append(row) if isinstance(row, User) else None
    return ctx


def _save(ctx, **fields):
    return ctx.client("chefe").put("/v1/admin/settings/legal", json={**EMPTY, **fields})


def test_padroes_das_variaveis(monkeypatch) -> None:
    for name in ("LEGAL_OPERATOR_NAME", "LEGAL_CONTACT_EMAIL", "LEGAL_DOCUMENT", "LEGAL_VERSION"):
        monkeypatch.delenv(name, raising=False)
    loaded = Settings(_env_file=None)
    assert (loaded.LEGAL_OPERATOR_NAME, loaded.LEGAL_CONTACT_EMAIL, loaded.LEGAL_DOCUMENT) == ("", "", "")
    assert loaded.LEGAL_VERSION == DEFAULT_LEGAL_VERSION
    assert Settings(_env_file=None, LEGAL_VERSION="  ").LEGAL_VERSION == DEFAULT_LEGAL_VERSION
    assert Settings(_env_file=None, LEGAL_VERSION=" 2027-01 ").LEGAL_VERSION == "2027-01"
    assert Settings(_env_file=None, LEGAL_VERSION="v" * 32).LEGAL_VERSION == "v" * 32


@pytest.mark.parametrize(
    "bad",
    [{"LEGAL_VERSION": "v" * 33}, {"LEGAL_CONTACT_EMAIL": "a@exemplo.com?bcc=b"}, {"LEGAL_OPERATOR_NAME": "a\nb"}],
)
def test_variaveis_invalidas_impedem_o_inicio(bad) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **bad)


def test_leitura_publica_sem_sessao(ctx) -> None:
    body = ctx.client().get("/v1/legal").json()
    assert body == {
        "operator_name": "", "contact_email": "", "contact_url": "", "document": "",
        "version": DEFAULT_LEGAL_VERSION, "terms_body": None, "privacy_body": None,
    }


def test_painel_prevalece_campo_a_campo(ctx, monkeypatch) -> None:
    monkeypatch.setattr(settings, "LEGAL_OPERATOR_NAME", "Do servidor")
    monkeypatch.setattr(settings, "LEGAL_DOCUMENT", "00.000.000/0001-00")
    saved = _save(ctx, operator_name=" Do painel ", contact_url="https://exemplo.com/contato", terms_body="## A\r\n- b")
    assert saved.status_code == 200
    assert saved.json()["defaults"]["operator_name"] == "Do servidor"
    assert saved.json()["saved"]["document"] is None

    public = ctx.client().get("/v1/legal").json()
    assert public["operator_name"] == "Do painel"
    assert public["document"] == "00.000.000/0001-00"
    assert public["contact_url"] == "https://exemplo.com/contato"
    assert public["terms_body"] == "## A\n- b"
    assert ctx.client().get("/v1/auth/capabilities").json()["legal"]["operator_name"] == "Do painel"

    _save(ctx)  # limpar volta ao .env
    assert ctx.client().get("/v1/legal").json()["operator_name"] == "Do servidor"


@pytest.mark.parametrize(
    "bad",
    [
        {"contact_url": "javascript:alert(1)"},
        {"contact_url": "https://conhecido.com@outro.com"},
        {"contact_email": "a@exemplo.com?bcc=b@exemplo.com"},
        {"version": "v" * 33},
        {"operator_name": "a\u202eb"},
        {"terms_body": "a\x00b"},
        {"terms_body": "a" * 20_001},
        {"desconhecido": "x"},
    ],
)
def test_painel_recusa_valores_invalidos(ctx, bad) -> None:
    assert _save(ctx, **bad).status_code == 422


def test_rotas_do_painel_exigem_admin_e_csrf(ctx) -> None:
    path = "/v1/admin/settings/legal"
    assert ctx.client().get(path).status_code == 401
    assert ctx.client("ana").get(path).status_code == 403
    assert ctx.client("ana").put(path, json=EMPTY).status_code == 403
    chefe = ctx.client("chefe")
    del chefe.headers["X-CSRF-Token"]
    assert chefe.put(path, json=EMPTY).status_code == 403


def test_auditoria_sem_o_conteudo(ctx) -> None:
    _save(ctx, operator_name="Fulano Sigiloso", terms_body="Texto sigiloso")
    logs = ctx.logs.getvalue()
    assert "admin.legal_updated" in logs and "operator_name" in logs
    assert "igiloso" not in logs


def test_modelo_pronto_passa_na_propria_validacao(ctx) -> None:
    preset = ctx.client("chefe").get("/v1/admin/settings/legal").json()["open_source_preset"]
    assert _save(ctx, **preset).status_code == 200


@pytest.mark.parametrize("value", [None, False, "true", 1])
def test_cadastro_exige_o_aceite(open_registration, value) -> None:
    body = {k: v for k, v in NEW.items() if k != "accepted_terms"}
    if value is not None:
        body["accepted_terms"] = value
    resp = open_registration.client().post("/v1/auth/register", json=body)
    assert resp.status_code == 422
    if not value:
        assert "Termos de Uso" in resp.json()["detail"][0]["msg"]
    assert len(open_registration.db.users) == 2


def test_cadastro_grava_data_e_versao_em_vigor(open_registration) -> None:
    ctx = open_registration
    _save(ctx, version="2027-02")
    assert ctx.client().post("/v1/auth/register", json=NEW).status_code == 201
    user = ctx.db.users[-1]
    assert user.terms_version == "2027-02"
    assert user.terms_accepted_at.tzinfo is not None
    assert _login(ctx.client(), "bia").status_code == 200


def test_conta_criada_pelo_admin_nao_registra_aceite(open_registration) -> None:
    ctx = open_registration
    body = {"name": "Bia Souza", "email": "bia@exemplo.com", "password": "SenhaForte123"}
    assert ctx.client("chefe").post("/v1/admin/users", json=body).status_code == 201
    assert ctx.db.users[-1].terms_version is None
    assert ctx.db.users[-1].terms_accepted_at is None
