"""Migrações, adoção de bancos antigos e verificação no startup.

Os testes com banco exigem um PostgreSQL descartável em TEST_POSTGRES_URL, com permissão para criar bancos:
postgresql+asyncpg://postgres:senha@localhost:5432/postgres. Sem a variável, são ignorados.
"""

import asyncio
import os
import uuid

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import pool, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from app import main
from app.core import migrations
from app.core.config import settings
from app.core.migrations import BASELINE, DatabaseStatus

SERVER_URL = os.getenv("TEST_POSTGRES_URL", "")
needs_postgres = pytest.mark.skipif(not SERVER_URL, reason="defina TEST_POSTGRES_URL")
CONFIG = Config(str(migrations.ALEMBIC_INI))


class _Database:
    def __init__(self, url: str) -> None:
        self.url = url

    def run(self, function, autocommit: bool = False):
        async def call():
            options = {"isolation_level": "AUTOCOMMIT"} if autocommit else {}
            engine = create_async_engine(self.url, poolclass=pool.NullPool, **options)
            try:
                async with engine.begin() as conn:
                    return await conn.run_sync(function)
            finally:
                await engine.dispose()

        return asyncio.run(call())

    def sql(self, *statements: str) -> None:
        self.run(lambda conn: [conn.execute(text(s)) for s in statements] and None)

    def scalar(self, statement: str):
        return self.run(lambda conn: conn.execute(text(statement)).scalar())

    def status(self) -> DatabaseStatus:
        return self.run(migrations.database_status)

    def start_app(self, monkeypatch) -> None:
        """Executa o startup da aplicação contra este banco."""
        monkeypatch.setattr(main, "engine", create_async_engine(self.url, poolclass=pool.NullPool))
        with TestClient(main.app) as client:
            assert client.get("/health").status_code == 200


@pytest.fixture
def db(monkeypatch):
    server = _Database(SERVER_URL)
    name = f"mig_{uuid.uuid4().hex}"
    server.run(lambda conn: conn.execute(text(f"CREATE DATABASE {name}")) and None, autocommit=True)
    url = make_url(SERVER_URL).set(database=name).render_as_string(hide_password=False)
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    yield _Database(url)
    server.run(lambda conn: conn.execute(text(f"DROP DATABASE {name} WITH (FORCE)")) and None, autocommit=True)


@pytest.fixture
def legacy(db):
    """Banco como o mecanismo antigo deixava: esquema da baseline, com dados e sem alembic_version."""
    command.upgrade(CONFIG, BASELINE)
    db.sql(
        "DROP TABLE alembic_version",
        # Escrito assim quando a coluna vinha do ALTER TABLE, e não do create_all
        "ALTER TABLE projects ALTER COLUMN distancia_entrada_m SET DEFAULT 0.0",
        "INSERT INTO users (id, nome, email, password_hash, role, is_active, created_at) "
        "VALUES ('u1', 'Ana', 'ana@exemplo.com', 'hash', 'user', true, now())",
    )
    return db


def test_historico_tem_uma_unica_ponta_e_comeca_na_baseline() -> None:
    script = migrations._script()
    assert len(script.get_heads()) == 1
    assert script.get_bases() == [BASELINE]


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (None, "antes do controle de migrações"),
        (DatabaseStatus("pending", "0001"), "migrações pendentes"),
        (DatabaseStatus("current", "0001"), None),
        (DatabaseStatus("newer", "9999"), None),
    ],
)
def test_startup_recusa_banco_sem_migracao(monkeypatch, status, error) -> None:
    monkeypatch.setattr(migrations, "_versioned_status", lambda _: status)
    if error is None:
        migrations.ensure_schema_ready(None)
    else:
        with pytest.raises(RuntimeError, match=error):
            migrations.ensure_schema_ready(None)


@needs_postgres
def test_banco_vazio_recebe_o_esquema_dos_modelos(db, monkeypatch) -> None:
    assert db.status().name == "empty"
    with pytest.raises(RuntimeError):
        db.start_app(monkeypatch)

    command.upgrade(CONFIG, "head")
    command.upgrade(CONFIG, "head")
    command.check(CONFIG)
    assert db.status().name == "current"
    assert db.scalar("SELECT smtp_port FROM system_settings WHERE id = 1") == 587
    db.start_app(monkeypatch)


@needs_postgres
def test_downgrade_remove_tudo_e_upgrade_recria(db) -> None:
    command.upgrade(CONFIG, "head")
    command.downgrade(CONFIG, "base")
    assert db.status().name == "empty"
    assert db.scalar("SELECT count(*) FROM pg_tables WHERE schemaname = 'public'") == 1  # alembic_version
    command.upgrade(CONFIG, "head")
    command.check(CONFIG)


@needs_postgres
def test_banco_antigo_e_adotado_sem_perder_dados(legacy, monkeypatch) -> None:
    assert legacy.status() == DatabaseStatus("legacy")
    # A consulta não altera o banco, e o upgrade direto falha sem deixar rastro
    with pytest.raises(Exception, match="already exists"):
        command.upgrade(CONFIG, "head")
    assert legacy.status() == DatabaseStatus("legacy")
    assert legacy.scalar("SELECT count(*) FROM pg_namespace WHERE nspname LIKE 'calceletrica%'") == 0
    with pytest.raises(RuntimeError):
        legacy.start_app(monkeypatch)

    assert legacy.run(migrations.adopt_database).name == "legacy"
    assert legacy.scalar("SELECT version_num FROM alembic_version") == BASELINE
    assert legacy.run(migrations.adopt_database).revision == BASELINE
    command.upgrade(CONFIG, "head")
    command.check(CONFIG)
    assert legacy.scalar("SELECT nome FROM users WHERE id = 'u1'") == "Ana"
    legacy.start_app(monkeypatch)


@needs_postgres
@pytest.mark.parametrize(
    ("change", "difference"),
    [
        ("ALTER TABLE users DROP COLUMN twofa_enabled", "coluna ausente: users.twofa_enabled"),
        ("DROP TABLE system_settings", "coluna ausente: system_settings.id"),
        ("ALTER TABLE users ALTER COLUMN nome TYPE varchar(80)", "coluna diferente: users.nome"),
        ("ALTER TABLE users ALTER COLUMN nome DROP NOT NULL", "coluna diferente: users.nome"),
        ("ALTER TABLE circuits ALTER COLUMN exige_dr SET DEFAULT false", "coluna diferente: circuits.exige_dr"),
        ("ALTER TABLE users ADD COLUMN novo text", "coluna desconhecida: users.novo"),
        ("DROP INDEX ix_users_email", "índice ausente: users.ix_users_email"),
        ("ALTER TABLE circuits DROP CONSTRAINT circuits_project_id_fkey", "restrição ausente: circuits.circuits_project_id"),
    ],
)
def test_banco_antigo_diferente_da_baseline_nao_e_marcado(legacy, change, difference) -> None:
    legacy.sql(change)
    status = legacy.run(migrations.adopt_database)
    assert status.name == "incomplete"
    assert any(item.startswith(difference) for item in status.differences)
    assert legacy.scalar("SELECT to_regclass('alembic_version')") is None


@needs_postgres
def test_indice_extra_nao_impede_a_adocao(legacy) -> None:
    legacy.sql("CREATE INDEX ix_extra ON users (nome)")
    assert legacy.run(migrations.adopt_database).name == "legacy"


@needs_postgres
def test_revisao_desconhecida_e_reconhecida_como_mais_nova(db, monkeypatch) -> None:
    command.upgrade(CONFIG, "head")
    db.sql("UPDATE alembic_version SET version_num = '9999_futura'")
    assert db.status() == DatabaseStatus("newer", "9999_futura")
    db.start_app(monkeypatch)
