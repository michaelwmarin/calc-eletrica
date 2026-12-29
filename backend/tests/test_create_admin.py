import asyncio
import io
import logging
import string
from types import SimpleNamespace

import pytest

from app.cli import create_admin
from app.core.audit import get_audit_logger
from app.core.security import verify_password
from app.schemas.auth import LoginRequest, RegisterRequest


class _Db:
    """Resolve as duas consultas do comando: por role e por e-mail."""

    def __init__(self, *users) -> None:
        self.users = list(users)
        self.commits = 0

    async def execute(self, stmt):
        params = stmt.compile().params.values()
        found = next((u.id for u in self.users if u.role in params or u.email in params), None)
        return SimpleNamespace(scalar_one_or_none=lambda: found)

    def add(self, user) -> None:
        user.id = "novo"
        self.users.append(user)

    async def commit(self) -> None:
        self.commits += 1


def _user(email, role):
    return SimpleNamespace(id="u1", email=email, role=role, is_active=True, password_hash="hash-original")


def test_cria_admin_uma_unica_vez_sem_registrar_a_senha() -> None:
    logs = io.StringIO()
    handler = logging.StreamHandler(logs)
    handler.setFormatter(get_audit_logger().handlers[0].formatter)
    get_audit_logger().addHandler(handler)
    db = _Db(_user("ana@exemplo.com", "user"))
    try:
        status, password = asyncio.run(create_admin.create_initial_admin(db))
    finally:
        get_audit_logger().removeHandler(handler)

    admin = db.users[-1]
    assert status == "created"
    assert (admin.email, admin.role, admin.is_active) == ("admin@calceletrica.com", "admin", True)
    assert verify_password(password, admin.password_hash)
    assert LoginRequest(email=admin.email, password=password)
    assert "admin.initial_created" in logs.getvalue()
    assert password not in logs.getvalue()

    original_hash = admin.password_hash
    assert asyncio.run(create_admin.create_initial_admin(db)) == ("exists", None)
    assert (len(db.users), db.commits, admin.password_hash) == (2, 1, original_hash)


@pytest.mark.parametrize(
    ("email", "role", "expected"),
    [("ana@exemplo.com", "admin", "exists"), (create_admin.ADMIN_EMAIL, "user", "email_taken")],
)
def test_nao_altera_conta_existente(email, role, expected) -> None:
    user = _user(email, role)
    db = _Db(user)
    assert asyncio.run(create_admin.create_initial_admin(db)) == (expected, None)
    assert db.users == [user]
    assert db.commits == 0
    assert (user.role, user.password_hash) == (role, "hash-original")


def test_senha_gerada_e_forte_e_aceita_pela_politica() -> None:
    passwords = {create_admin.generate_password() for _ in range(200)}
    assert len(passwords) == 200
    for password in passwords:
        assert len(password) == 16
        for chars in (string.ascii_lowercase, string.ascii_uppercase, string.digits, string.punctuation):
            assert any(ch in chars for ch in password)
        RegisterRequest(nome="Administrador", email=create_admin.ADMIN_EMAIL, password=password, accepted_terms=True)
