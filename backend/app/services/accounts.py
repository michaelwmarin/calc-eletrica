"""Criação de contas, usada pelo cadastro público e pelo painel."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.user import User


class EmailAlreadyRegisteredError(Exception):
    """Já existe uma conta com o e-mail."""


async def create_account(
    db: AsyncSession, *, nome: str, email: str, password: str, role: str = "user", terms_version: str | None = None
) -> User:
    """`terms_version` só existe quando a própria pessoa aceitou os termos no cadastro."""
    email = email.strip().lower()
    if (await db.execute(select(User).where(User.email == email))).scalar_one_or_none():
        raise EmailAlreadyRegisteredError
    now = datetime.now(timezone.utc)
    user = User(
        id=str(uuid.uuid4()),
        nome=nome.strip(),
        email=email,
        password_hash=hash_password(password),
        role=role,
        is_active=True,
        twofa_enabled=False,
        terms_accepted_at=now if terms_version else None,
        terms_version=terms_version,
        created_at=now,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        # Dois pedidos simultâneos com o mesmo e-mail. O erro original não segue adiante: ele contém o endereço
        await db.rollback()
        raise EmailAlreadyRegisteredError from exc
    return user
