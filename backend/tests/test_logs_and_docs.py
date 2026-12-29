"""Logs sem dados sensíveis, AUDIT_LOG_FILE sem permissão e documentação da API."""

import logging
import os
import subprocess
import sys
from pathlib import Path

import pytest

from app.core import audit
from app.core.database import engine
from app.core.logs import DropQueryString, RedactingFormatter, configure_logging

BACKEND = Path(__file__).resolve().parents[1]


def _record(message: str, *args, name: str = "calceletrica.api", exc_info=None) -> logging.LogRecord:
    return logging.LogRecord(name, logging.ERROR, __file__, 1, message, args, exc_info)


def test_engine_esconde_os_parametros() -> None:
    assert engine.sync_engine.hide_parameters is True


def test_formato_com_data_utc_e_sem_dados_sensiveis() -> None:
    record = _record("falha de %s em postgresql+asyncpg://app:s3nh4@postgres:5432/db", "ana@exemplo.com.br")
    record.created = 0
    text = RedactingFormatter().format(record)
    assert text.startswith("1970-01-01T00:00:00.000+00:00 ERROR calceletrica.api: ")
    assert "ana@" not in text and "s3nh4" not in text


def test_traceback_tambem_e_mascarado() -> None:
    try:
        raise ValueError("Key (email)=(ana@exemplo.com) already exists.")
    except ValueError:
        text = RedactingFormatter().format(_record("erro", exc_info=sys.exc_info()))
    assert "ValueError" in text and "ana@exemplo.com" not in text


def test_log_de_acesso_sem_a_consulta() -> None:
    record = _record(
        '%s - "%s %s HTTP/%s" %d', "10.0.0.1:1", "GET", "/v1/x?q=ana@exemplo.com&token=abc", "1.1", 200,
        name="uvicorn.access",
    )
    DropQueryString().filter(record)
    assert record.getMessage() == '10.0.0.1:1 - "GET /v1/x HTTP/1.1" 200'


def test_configuracao_pode_ser_repetida() -> None:
    configure_logging()
    configure_logging()
    root = logging.getLogger()
    assert sum(isinstance(h.formatter, RedactingFormatter) for h in root.handlers) == 1
    access = logging.getLogger("uvicorn.access")
    assert not access.handlers and access.propagate
    assert sum(isinstance(f, DropQueryString) for f in access.filters) == 1


@pytest.fixture
def audit_handlers(monkeypatch):
    """Registra um evento com o logger ainda sem handlers, como na primeira ação do processo."""
    logger = logging.getLogger(audit.AUDIT_LOGGER_NAME)
    created = []

    def first_event(log_file: str) -> list[logging.Handler]:
        monkeypatch.setenv("AUDIT_LOG_FILE", log_file)
        # Aqui, e não na preparação: o pytest acrescenta os handlers dele ao iniciar o teste
        monkeypatch.setattr(logger, "handlers", [])
        monkeypatch.setattr(logger, "propagate", logger.propagate)
        audit.log_audit_event("auth.login")
        created.extend(logger.handlers)
        return logger.handlers

    yield first_event
    for handler in created:
        handler.close()


def test_audit_log_file_sem_permissao_mantem_o_log_do_container(audit_handlers, caplog) -> None:
    handlers = audit_handlers("/proc/sem-permissao/audit.log")
    audit.log_audit_event("auth.login")
    assert [type(h) for h in handlers] == [logging.StreamHandler]
    assert caplog.text.count("AUDIT_LOG_FILE não pode ser gravado") == 1


def test_audit_log_file_gravavel(audit_handlers, tmp_path) -> None:
    target = tmp_path / "novo" / "audit.log"
    audit_handlers(str(target))
    assert '"auth.login"' in target.read_text(encoding="utf-8")


_CLIENT = """
from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)
docs = client.get("/docs")
api = client.get("/openapi.json")
print(docs.status_code, api.status_code, "content-security-policy" in docs.headers)
print(api.json().get("servers"), "openapi.json" in docs.text, "content-security-policy" in client.get("/health").headers)
"""


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        ({}, "404 404 False\nNone False False"),
        ({"DEBUG": "true"}, "404 404 False\nNone False False"),
        ({"ENABLE_API_DOCS": ""}, "404 404 False\nNone False False"),
        (
            {"ENABLE_API_DOCS": "true", "BASE_PATH": "/eletrica"},
            "200 200 True\n[{'url': '/eletrica/api'}] True False",
        ),
    ],
)
def test_documentacao_so_com_enable_api_docs(env, expected) -> None:
    clean = {k: v for k, v in os.environ.items() if k not in ("DEBUG", "ENABLE_API_DOCS", "BASE_PATH")}
    result = subprocess.run(
        [sys.executable, "-c", _CLIENT], cwd=BACKEND, env={**clean, **env}, capture_output=True, text=True, timeout=60
    )
    assert result.stdout.strip() == expected, result.stderr[-2000:]
