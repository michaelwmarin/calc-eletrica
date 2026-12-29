"""Situação do banco em relação às migrações do Alembic e adoção de bancos criados antes dele."""

import logging
import re
from dataclasses import dataclass, field
from pathlib import Path

from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, text

logger = logging.getLogger("calceletrica.migrations")

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"
BASELINE = "0001_baseline"
# Tabelas que a aplicação criava ao iniciar, antes do Alembic
BASELINE_TABLES = ("users", "projects", "circuits", "system_settings")
_CHECK_SCHEMA = "calceletrica_baseline_check"


@dataclass(frozen=True)
class DatabaseStatus:
    """Situações:

    empty       sem tabelas da aplicação
    current     na revisão mais recente
    pending     há migrações a aplicar
    newer       revisão que esta versão do código não conhece
    legacy      criado antes do Alembic e igual à baseline: pode ser adotado
    incomplete  criado antes do Alembic e diferente da baseline: não pode ser adotado
    """

    name: str
    revision: str = ""
    differences: list[str] = field(default_factory=list)


def _script() -> ScriptDirectory:
    return ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))


def _versioned_status(conn: Connection) -> DatabaseStatus | None:
    """Situação de um banco com revisão registrada; None se não houver nenhuma."""
    current = set(MigrationContext.configure(conn).get_current_heads())
    if not current:
        return None
    script = _script()
    revision = ",".join(sorted(current))
    if current == set(script.get_heads()):
        return DatabaseStatus("current", revision)
    known = {item.revision for item in script.walk_revisions()}
    return DatabaseStatus("pending" if current <= known else "newer", revision)


def _normalize_default(value: str | None) -> str | None:
    """'0'::double precision e 0.0 são o mesmo padrão, escrito por create_all e por ALTER TABLE."""
    if value is None:
        return None
    literal = re.sub(r"^'(.*)'(::[\w ]+)?$", r"\1", value)
    try:
        return f"{float(literal):g}"
    except ValueError:
        return literal


def _describe(conn: Connection, schema: str) -> dict[str, dict[str, str]]:
    """Colunas, restrições e índices das tabelas da baseline, como o PostgreSQL os registra."""
    # Com o schema no search_path, as definições saem sem o nome dele e podem ser comparadas
    conn.execute(text("SELECT set_config('search_path', quote_ident(:schema), true)"), {"schema": schema})
    params = {"schema": schema, "tables": list(BASELINE_TABLES)}
    source = (
        "JOIN pg_class t ON t.oid = {ref} JOIN pg_namespace n ON n.oid = t.relnamespace "
        "WHERE n.nspname = :schema AND t.relkind IN ('r', 'p') AND t.relname = ANY(:tables) "
    )
    columns = conn.execute(
        text(
            "SELECT t.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, "
            "pg_get_expr(d.adbin, d.adrelid) FROM pg_attribute a "
            "LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum "
            + source.format(ref="a.attrelid")
            + "AND a.attnum > 0 AND NOT a.attisdropped"
        ),
        params,
    )
    result: dict[str, dict[str, str]] = {"coluna": {}, "restrição": {}, "índice": {}}
    for table, name, type_, not_null, default in columns:
        null = "NOT NULL" if not_null else "NULL"
        result["coluna"][f"{table}.{name}"] = f"{type_} {null} DEFAULT {_normalize_default(default)}"
    constraints = conn.execute(
        text(
            "SELECT t.relname, c.conname, pg_get_constraintdef(c.oid) FROM pg_constraint c "
            + source.format(ref="c.conrelid")
            + "AND c.contype IN ('p', 'u', 'f', 'c')"
        ),
        params,
    )
    result["restrição"] = {f"{table}.{name}": definition for table, name, definition in constraints}
    indexes = conn.execute(
        text(
            "SELECT t.relname, i.relname, split_part(pg_get_indexdef(x.indexrelid), ' USING ', 2), x.indisunique "
            "FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid "
            + source.format(ref="x.indrelid")
            + "AND x.indisvalid"
        ),
        params,
    )
    result["índice"] = {f"{table}.{name}": f"{definition} unique={unique}" for table, name, definition, unique in indexes}
    return result


def _baseline_differences(conn: Connection) -> list[str]:
    """Compara o banco com a baseline, criada em um schema temporário que é sempre desfeito."""
    schema = conn.execute(text("SELECT current_schema()")).scalar_one()
    savepoint = conn.begin_nested()
    try:
        actual = _describe(conn, schema)
        conn.execute(text(f"CREATE SCHEMA {_CHECK_SCHEMA}"))
        conn.execute(text(f"SET LOCAL search_path TO {_CHECK_SCHEMA}"))
        with Operations.context(MigrationContext.configure(conn)):
            _script().get_revision(BASELINE).module.upgrade()
        expected = _describe(conn, _CHECK_SCHEMA)
    finally:
        savepoint.rollback()

    differences = []
    for kind, items in expected.items():
        for name, definition in items.items():
            found = actual[kind].get(name)
            if found is None:
                differences.append(f"{kind} ausente: {name}")
            elif found != definition:
                differences.append(f"{kind} diferente: {name} (esperado: {definition}; encontrado: {found})")
    # Índices e restrições extras não impedem a adoção; colunas extras indicam outra versão do esquema
    differences += [f"coluna desconhecida: {name}" for name in actual["coluna"].keys() - expected["coluna"].keys()]
    return sorted(differences)


def database_status(conn: Connection) -> DatabaseStatus:
    versioned = _versioned_status(conn)
    if versioned:
        return versioned
    found = conn.execute(
        text("SELECT count(*) FROM pg_tables WHERE schemaname = current_schema() AND tablename = ANY(:tables)"),
        {"tables": list(BASELINE_TABLES)},
    ).scalar_one()
    if not found:
        return DatabaseStatus("empty")
    differences = _baseline_differences(conn)
    return DatabaseStatus("incomplete" if differences else "legacy", differences=differences)


def adopt_database(conn: Connection) -> DatabaseStatus:
    """Registra a baseline em um banco antigo, só se ele for igual a ela. Retorna a situação encontrada."""
    status = database_status(conn)
    if status.name == "legacy":
        MigrationContext.configure(conn).stamp(_script(), BASELINE)
        conn.execute(text("INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING"))
    return status


def ensure_schema_ready(conn: Connection) -> None:
    """Impede a aplicação de iniciar com migrações pendentes. Não altera o banco."""
    status = _versioned_status(conn)
    if status is None:
        raise RuntimeError(
            "O banco está vazio ou foi criado antes do controle de migrações. "
            "Execute ./scripts/migrate_db.sh no servidor ou veja \"Migrações do banco\" no README.md."
        )
    if status.name == "pending":
        raise RuntimeError(
            f"Há migrações pendentes (o banco está em {status.revision}). "
            "Execute ./scripts/migrate_db.sh no servidor ou veja \"Migrações do banco\" no README.md."
        )
    if status.name == "newer":
        # Permite voltar para a versão anterior do código sem desfazer a migração
        logger.warning("O banco está em uma revisão desconhecida por esta versão: %s", status.revision)
