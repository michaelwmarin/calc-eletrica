"""Cria as contas dos testes de interface. Só aceita o banco descartável de check-e2e.sh, já migrado."""

import asyncio
import os
import sys

from sqlalchemy.engine import make_url

import app.main  # noqa: F401 - registra todos os modelos
from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.security import hash_password
from app.models.user import User

# Uma conta por papel e por tela: os testes rodam em paralelo sem dividir a sessão
SCREENS = ("celular", "desktop")
ACCOUNTS = {"admin": "admin", "entrada": "user", "obra": "user"}


async def main() -> None:
    url = make_url(settings.DATABASE_URL)
    if (url.host, url.database) != ("127.0.0.1", "calc_eletrica_e2e"):
        sys.exit("[ERRO] Este script só roda no banco descartável dos testes de interface.")
    password_hash = hash_password(os.environ["E2E_PASSWORD"])
    async with AsyncSessionLocal() as db:
        for screen in SCREENS:
            for name, role in ACCOUNTS.items():
                db.add(
                    User(
                        email=f"{name}-{screen}@example.com",
                        nome=f"{name.title()} de Souza Exemplo ({screen})",
                        password_hash=password_hash,
                        role=role,
                    )
                )
        await db.commit()
    await engine.dispose()


asyncio.run(main())
