import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
from starlette.requests import Request

from app.core.security import hash_password, verify_password
from app.schemas.auth import PasswordUpdate, ProfileNameUpdate


def test_profile_name_schema_limpa_e_valida_limites() -> None:
    payload = ProfileNameUpdate(nome="  Maria Silva  ")
    assert payload.nome == "Maria Silva"

    with pytest.raises(ValidationError):
        ProfileNameUpdate(nome=" ")
    with pytest.raises(ValidationError):
        ProfileNameUpdate(nome="x" * 121)


def test_password_schema_valida_minimo_e_senhas_diferentes() -> None:
    with pytest.raises(ValidationError):
        PasswordUpdate(current_password="atual", new_password="1234567")
    with pytest.raises(ValidationError):
        PasswordUpdate(current_password="senha-atual", new_password="senha-atual")


class _ScalarResult:
    def __init__(self, value):
        self.value = value

    def scalar_one(self):
        return self.value


class _Db:
    def __init__(self, user):
        self.user = user
        self.committed = False

    async def execute(self, _stmt):
        return _ScalarResult(self.user)

    async def commit(self):
        self.committed = True


def _request() -> Request:
    return Request(
        {
            "type": "http",
            "method": "PUT",
            "path": "/",
            "headers": [],
            "query_string": b"",
            "server": ("test", 80),
            "client": ("test", 123),
        }
    )


def test_password_update_rejeita_atual_incorreta_e_atualiza_hash(monkeypatch) -> None:
    from app.api.v1 import profile

    async def allow(_request, _user_id):
        return None

    monkeypatch.setattr(profile, "enforce_profile_password_rate_limit", allow)

    user = SimpleNamespace(id="u1", email="user@example.com", password_hash=hash_password("SenhaAtual1"))
    async def run() -> None:
        db = _Db(user)
        with pytest.raises(HTTPException) as exc:
            await profile.update_password(
                PasswordUpdate(current_password="errada", new_password="NovaSenha123"),
                _request(),
                user,
                db,
            )
        assert exc.value.status_code == 401

        db = _Db(user)
        await profile.update_password(
            PasswordUpdate(current_password="SenhaAtual1", new_password="NovaSenha123"),
            _request(),
            user,
            db,
        )
        assert db.committed
        assert verify_password("NovaSenha123", user.password_hash)
        assert not verify_password("SenhaAtual1", user.password_hash)

    asyncio.run(run())


def test_new_profile_endpoints_protecao_auth_csrf() -> None:
    from app.main import app

    client = TestClient(app)
    assert client.put("/v1/profile/me", json={"nome": "Maria"}).status_code == 403
    assert client.put("/v1/profile/password", json={"current_password": "atual", "new_password": "NovaSenha123"}).status_code == 403

    client.cookies.set("csrf_token", "token")
    headers = {"X-CSRF-Token": "token"}
    assert client.put("/v1/profile/me", json={"nome": "Maria"}, headers=headers).status_code == 401
    assert client.put("/v1/profile/password", json={"current_password": "atual", "new_password": "NovaSenha123"}, headers=headers).status_code == 401
