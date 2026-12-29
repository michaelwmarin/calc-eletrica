"""Auditoria no banco: gravação sanitizada, limites, prazo de guarda e consulta pelo administrador.

Os testes com banco exigem TEST_POSTGRES_URL, como os de migrações.
"""

import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from test_admin_settings_2fa import ctx  # noqa: F401 - fixture
from test_migrations import CONFIG, db, needs_postgres  # noqa: F401 - fixture

from app.api import deps
from app.core import audit, audit_store
from app.core.audit_store import (
    PURGE_BATCH,
    QUEUE_SIZE,
    AuditRecord,
    AuditStore,
    AuditTableMissingError,
    clean_details,
    mask_email,
    purge_expired,
)
from app.core.database import get_db
from app.main import app
from app.models.user import User

STORE_LOGGER = "calceletrica.audit_store"
SEARCH = "/v1/admin/audit-events/search"


@pytest.fixture(autouse=True)
def _no_redis(monkeypatch):
    """Os limites contam na memória, sem tentar uma conexão."""

    async def offline(*_args, **_kwargs):
        raise ConnectionError

    monkeypatch.setattr(audit_store.rate_limiter, "hit", offline)


@pytest.fixture
def sessions(db):
    command.upgrade(CONFIG, "head")
    db.sql(
        "INSERT INTO users (id, nome, email, password_hash, role, is_active, twofa_enabled, created_at) "
        "VALUES ('u1', 'Ana', 'ana@exemplo.com', 'hash', 'user', true, false, now())"
    )
    return _sessions(db)


def _sessions(database):
    return async_sessionmaker(create_async_engine(database.url, poolclass=pool.NullPool), expire_on_commit=False)


def _capture(monkeypatch) -> AuditStore:
    """Eventos registrados pela aplicação vão para um armazém próprio do teste."""
    store = AuditStore(session_factory=None)
    monkeypatch.setattr(audit, "_sink", store.receive)
    return store


# --- Sem banco ------------------------------------------------------------------------------


def test_evento_chega_mascarado_e_sem_segredos(monkeypatch) -> None:
    store = _capture(monkeypatch)
    audit.log_audit_event(
        "admin.user_created",
        actor_id="u1",
        actor_email="Ana@Exemplo.com",
        resource_label="bia@exemplo.com",
        details={"password": "x", "api_token": "y", "changed_fields": ["a", "b"], "nota": "de c@d.com", "vazio": None},
    )
    (record,) = store._queue
    assert record.actor_label == "a***@exemplo.com"
    assert clean_details(record.details) == {"changed_fields": "a, b", "nota": "de c***@d.com"}


def test_consulta_da_auditoria_nao_gera_linha(monkeypatch) -> None:
    store = _capture(monkeypatch)
    audit.log_audit_event("admin.audit_view")
    assert not store._queue


@pytest.mark.parametrize("value", [None, "", "sem-arroba", "@dominio", "local@"])
def test_mascara_ignora_o_que_nao_e_email(value) -> None:
    assert mask_email(value) is None


def _admitted(records) -> list:
    store = AuditStore(session_factory=None)

    async def run():
        return [extra for r in records if (extra := await store._admit(r)) is not None]

    return asyncio.run(run())


def test_enxurrada_de_uma_origem_vira_resumo() -> None:
    extras = _admitted([AuditRecord("auth.login", "failure", "203.0.113.9")] * 130)
    assert [e["suppressed"] for e in extras if e] == [1, 10, 100]
    assert len(extras) == 23


def test_ipv6_do_mesmo_64_conta_como_uma_origem() -> None:
    records = [AuditRecord("auth.login", "failure", f"2001:db8::{i:x}") for i in range(1, 31)]
    assert len(_admitted(records)) == 22


def test_acoes_do_administrador_nunca_sao_descartadas() -> None:
    assert len(_admitted([AuditRecord("admin.user_deleted", "success", "203.0.113.9", "u1")] * 400)) == 400


def test_fila_reserva_espaco_para_eventos_internos(caplog) -> None:
    store = AuditStore(session_factory=None)
    for _ in range(QUEUE_SIZE):
        store.enqueue(AuditRecord("auth.login", "failure", "203.0.113.9"))
    assert len(store._queue) == QUEUE_SIZE // 2
    for _ in range(QUEUE_SIZE):
        store.enqueue(AuditRecord("admin.user_deleted", "success", "203.0.113.9"))
    assert len(store._queue) == QUEUE_SIZE
    assert "Fila da auditoria cheia" in caplog.text


def test_consulta_exige_admin_e_csrf(ctx) -> None:
    assert ctx.client().post(SEARCH, json={}).status_code in (401, 403)
    assert ctx.client("ana").post(SEARCH, json={}).status_code == 403
    chefe = ctx.client("chefe")
    assert chefe.post(SEARCH, json={"days": 91}).status_code == 422
    del chefe.headers["X-CSRF-Token"]
    assert chefe.post(SEARCH, json={}).status_code == 403


# --- Com banco ------------------------------------------------------------------------------


@needs_postgres
def test_tabela_ausente_tem_excecao_propria_e_nao_e_erro(db, caplog) -> None:
    caplog.set_level(logging.INFO, STORE_LOGGER)
    store = AuditStore(_sessions(db))
    with pytest.raises(AuditTableMissingError):
        asyncio.run(purge_expired(store.session_factory))

    store.enqueue(AuditRecord("auth.logout", "success", "203.0.113.9"))

    async def run():
        await store._purge_if_due()
        await store.drain()

    asyncio.run(run())
    levels = [r.levelno for r in caplog.records if r.name == STORE_LOGGER]
    assert levels == [logging.INFO, logging.INFO]


@needs_postgres
def test_outro_erro_do_banco_continua_como_error(db, sessions, caplog) -> None:
    db.sql("ALTER TABLE audit_events RENAME COLUMN created_at TO outra")
    store = AuditStore(sessions)
    store.enqueue(AuditRecord("auth.logout", "success", "203.0.113.9", "u1", "segredo-na-linha"))

    async def run():
        await store._purge_if_due()
        await store.drain()

    asyncio.run(run())
    errors = [r.getMessage() for r in caplog.records if r.levelno == logging.ERROR]
    assert len(errors) == 2 and all("ProgrammingError" in message for message in errors)
    assert "segredo-na-linha" not in caplog.text
    assert not store._queue


@needs_postgres
def test_limpeza_apaga_so_o_que_passou_de_90_dias(db, sessions) -> None:
    total = PURGE_BATCH * 2 + 1
    db.sql(
        "INSERT INTO audit_events (created_at, event_type, outcome) "
        f"SELECT now() - interval '91 days', 'velho', 'success' FROM generate_series(1, {total})",
        "INSERT INTO audit_events (created_at, event_type, outcome) "
        "VALUES (now() - interval '89 days', 'recente', 'success')",
    )
    assert asyncio.run(purge_expired(sessions)) == total
    assert db.scalar("SELECT string_agg(event_type, ',') FROM audit_events") == "recente"


@needs_postgres
def test_historico_sobrevive_a_conta(db, sessions) -> None:
    store = AuditStore(sessions)
    for actor in ("u1", "ja-excluido"):
        store.enqueue(AuditRecord("auth.logout", "success", "203.0.113.9", actor, "a***@exemplo.com"))
    asyncio.run(store.drain())
    assert db.scalar("SELECT count(*) FROM audit_events WHERE actor_user_id = 'u1'") == 1
    db.sql("DELETE FROM users WHERE id = 'u1'")
    assert db.scalar("SELECT count(*) FROM audit_events WHERE actor_user_id IS NULL AND actor_label IS NOT NULL") == 2


@needs_postgres
def test_tarefa_grava_e_encerra_sem_perder_eventos(db, sessions, monkeypatch) -> None:
    store = AuditStore(sessions)
    monkeypatch.setattr(audit, "_sink", store.receive)

    async def run():
        store.start()
        audit.log_audit_event("admin.initial_created", details={"n": 1})
        for _ in range(100):
            await asyncio.sleep(0.05)
            if not store._queue:
                break
        assert not store._queue
        audit.log_audit_event("admin.initial_created", details={"n": 2})
        await store.stop()

    asyncio.run(run())
    assert db.scalar("SELECT count(*) FROM audit_events") == 2


@needs_postgres
def test_consulta_filtrada_e_paginada(db, sessions, monkeypatch) -> None:
    store = AuditStore(sessions)
    now = datetime.now(timezone.utc)
    for i in range(5):
        store.enqueue(
            AuditRecord("auth.login", "success", "203.0.113.9", "u1", "a***@exemplo.com", created_at=now - timedelta(hours=i))
        )
    store.enqueue(AuditRecord("auth.login", "failure", "198.51.100.7", details={"reason": "invalid_password"}))
    store.enqueue(AuditRecord("auth.logout", "success", "203.0.113.9", "u1", created_at=now - timedelta(days=30)))
    asyncio.run(store.drain())

    async def session():
        async with sessions() as opened:
            yield opened

    admin = User(id="chefe", nome="Chefe", email="chefe@exemplo.com", role="admin", is_active=True)
    monkeypatch.setitem(app.dependency_overrides, get_db, session)
    monkeypatch.setitem(app.dependency_overrides, deps.require_admin, lambda: admin)
    monkeypatch.setitem(app.dependency_overrides, deps.enforce_csrf, lambda: None)
    client = TestClient(app)

    def search(**filters):
        response = client.post(SEARCH, json=filters)
        assert response.status_code == 200, response.text
        return response.json()

    first = search(page_size=4)
    assert (first["total"], len(first["items"]), first["retention_days"]) == (6, 4, 90)
    assert len(search(page_size=4, page=2)["items"]) == 2
    dates = [item["created_at"] for item in first["items"]]
    assert dates == sorted(dates, reverse=True)
    assert search(days=90)["total"] == 7
    assert search(days=90, event_type="auth.logout")["total"] == 1
    (failed,) = search(outcome="failure")["items"]
    assert failed["details"] == {"reason": "invalid_password"} and failed["actor_name"] is None
    assert search(q="ANA@exemplo")["total"] == 5
    assert search(q="198.51")["total"] == 1
    assert search(q="%")["total"] == 0
    assert "hash" not in json.dumps(first)
