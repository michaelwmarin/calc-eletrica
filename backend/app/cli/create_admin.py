"""Cria a conta administradora inicial, se ainda não houver nenhuma. Usado pelo setup.sh.

A saída padrão tem linhas chave=valor. O status é "created" (seguido de email e password),
"exists" (já há administrador) ou "email_taken" (o e-mail pertence a uma conta comum).
"""

import asyncio
import secrets
import string
import sys

from sqlalchemy import select

from app.cli import audit_to_container_log
from app.core.audit import log_audit_event
from app.core.audit_store import audit_store
from app.core.database import AsyncSessionLocal, engine
from app.core.security import hash_password
from app.models import project as _project_models  # noqa: F401
from app.models.user import User

ADMIN_EMAIL = "admin@calceletrica.com"
PASSWORD_LENGTH = 16
# Sem caracteres fáceis de confundir ao copiar do terminal (0/O, 1/l/I)
_CLASSES = tuple(
    "".join(ch for ch in chars if ch not in "0O1lI")
    for chars in (string.ascii_lowercase, string.ascii_uppercase, string.digits)
) + ("!@#%*-_=+?",)


def generate_password() -> str:
    alphabet = "".join(_CLASSES)
    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(PASSWORD_LENGTH))
        if all(any(ch in chars for ch in password) for chars in _CLASSES):
            return password


async def create_initial_admin(db) -> tuple[str, str | None]:
    """Retorna (status, senha). A senha só existe quando a conta é criada."""
    if (await db.execute(select(User.id).where(User.role == "admin").limit(1))).scalar_one_or_none():
        return "exists", None
    # O cadastro pode ser público: promover uma conta existente daria acesso a quem registrou o e-mail antes.
    if (await db.execute(select(User.id).where(User.email == ADMIN_EMAIL))).scalar_one_or_none():
        return "email_taken", None

    password = generate_password()
    user = User(
        nome="Administrador",
        email=ADMIN_EMAIL,
        password_hash=hash_password(password),
        role="admin",
        is_active=True,
    )
    db.add(user)
    await db.commit()
    log_audit_event("admin.initial_created", actor_id=user.id, actor_email=user.email, details={"source": "cli"})
    return "created", password


async def run() -> int:
    try:
        async with AsyncSessionLocal() as db:
            status, password = await create_initial_admin(db)
        await audit_store.drain()
    finally:
        await engine.dispose()
    print(f"status={status}")
    if password:
        print(f"email={ADMIN_EMAIL}\npassword={password}")
    return 0


if __name__ == "__main__":
    audit_to_container_log()
    sys.exit(asyncio.run(run()))
