"""Nomes oficiais (CORS_ORIGINS e PUBLIC_APP_URL), nomes antigos e valores padrão."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings

NEW = "https://novo.exemplo.com"
OLD = "https://antigo.exemplo.com"
DEFAULT = "https://localhost"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch) -> None:
    for name in ("CORS_ORIGINS", "ALLOWED_ORIGINS", "PUBLIC_APP_URL", "APP_PUBLIC_URL", "ALLOW_SAME_ORIGIN"):
        monkeypatch.delenv(name, raising=False)


def _settings(**overrides: str) -> Settings:
    base = {
        "APP_ENV": "production",
        "SECRET_KEY": "a" * 40,
        "DATABASE_URL": "postgresql+asyncpg://u:Forte123456@postgres:5432/db",
        "REDIS_URL": "redis://:Forte123@redis:6379/0",
        "PAYMENT_WEBHOOK_SECRET": "b" * 32,
    }
    return Settings(_env_file=None, **{**base, **overrides})


PRECEDENCE = [
    pytest.param(NEW, OLD, NEW, id="novo-prevalece"),
    pytest.param(NEW, None, NEW, id="so-novo"),
    pytest.param(None, OLD, OLD, id="so-antigo"),
    pytest.param("", OLD, OLD, id="novo-vazio"),
    pytest.param("  ", OLD, OLD, id="novo-em-branco"),
    pytest.param(None, None, DEFAULT, id="nenhum"),
    pytest.param("", " ", DEFAULT, id="ambos-vazios"),
]


@pytest.mark.parametrize(("new", "old", "expected"), PRECEDENCE)
def test_precedencia_dos_nomes(monkeypatch, new, old, expected) -> None:
    # Pelo ambiente, como o Compose entrega as variáveis do .env
    for name, value in (("CORS_ORIGINS", new), ("ALLOWED_ORIGINS", old), ("PUBLIC_APP_URL", new), ("APP_PUBLIC_URL", old)):
        if value is not None:
            monkeypatch.setenv(name, value)
    config = _settings()
    assert config.cors_origins == [expected]
    assert config.PUBLIC_APP_URL == expected


def test_lista_de_origens_ignora_itens_vazios() -> None:
    assert _settings(CORS_ORIGINS=f" {NEW}/ ,, {OLD}").cors_origins == [NEW, OLD]
    assert _settings(CORS_ORIGINS=" , ", ALLOWED_ORIGINS=OLD).cors_origins == [OLD]


@pytest.mark.parametrize("name", ["CORS_ORIGINS", "ALLOWED_ORIGINS"])
@pytest.mark.parametrize("value", ["*", "https://*.exemplo.com", f"{NEW},*", "http://novo.exemplo.com", "novo.exemplo.com"])
def test_origens_invalidas_sao_rejeitadas(name, value) -> None:
    with pytest.raises(ValidationError, match=name):
        _settings(**{name: value})


@pytest.mark.parametrize("name", ["PUBLIC_APP_URL", "APP_PUBLIC_URL"])
@pytest.mark.parametrize("value", ["http://novo.exemplo.com", f"{NEW}/caminho", "novo.exemplo.com"])
def test_endereco_publico_invalido_e_rejeitado(name, value) -> None:
    with pytest.raises(ValidationError):
        _settings(**{name: value})


def test_sem_same_origin_exige_origem_explicita() -> None:
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        _settings(ALLOW_SAME_ORIGIN="false")
    assert _settings(ALLOW_SAME_ORIGIN="false", CORS_ORIGINS=NEW).cors_origins == [NEW]
    assert _settings(ALLOW_SAME_ORIGIN="false", ALLOWED_ORIGINS=OLD).cors_origins == [OLD]


def test_endereco_local_nao_vai_para_links() -> None:
    assert _settings().configured_public_url == ""
    assert _settings(PUBLIC_APP_URL=f"{DEFAULT}/").configured_public_url == ""
    assert _settings(PUBLIC_APP_URL=NEW).configured_public_url == NEW
    assert _settings(APP_PUBLIC_URL=OLD).configured_public_url == OLD
