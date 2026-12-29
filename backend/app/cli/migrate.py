"""Consulta a situação do banco e adota bancos criados antes do Alembic. Usado por setup.sh e scripts/migrate_db.sh.

  python -m app.cli.migrate status   mostra status=<situação>, sem alterar o banco
  python -m app.cli.migrate adopt    registra a revisão inicial, se o esquema for igual a ela

As situações estão em app/core/migrations.py. Para aplicar migrações, use "alembic upgrade head".
"""

import argparse
import asyncio
import sys

from app.core.database import engine
from app.core.migrations import BASELINE, DatabaseStatus, adopt_database, database_status


async def _in_transaction(function) -> DatabaseStatus:
    try:
        async with engine.begin() as conn:
            return await conn.run_sync(function)
    finally:
        await engine.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli.migrate")
    parser.add_argument("command", choices=("status", "adopt"))
    command = parser.parse_args(argv).command

    status = asyncio.run(_in_transaction(database_status if command == "status" else adopt_database))
    for difference in status.differences:
        print(f"- {difference}", file=sys.stderr)
    if command == "status":
        print(f"status={status.name}")
        if status.revision:
            print(f"revision={status.revision}")
        return 0

    if status.name == "legacy":
        print(f"Banco adotado na revisão {BASELINE}.")
    elif status.revision:
        print(f"Nada a adotar: o banco já está na revisão {status.revision}.")
    elif status.name == "empty":
        print('Nada a adotar: o banco está vazio. Execute "alembic upgrade head".')
    else:
        print("Erro: o esquema é diferente do esperado. Nada foi alterado.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
