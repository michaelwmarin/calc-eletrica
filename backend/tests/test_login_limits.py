from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api import deps
from app.api.v1 import auth
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import client_network, rate_limiter
from app.core.security import hash_password
from app.main import app
from app.models.system_settings import default_settings
from app.services.password_reset import create_reset_token

EMAIL = "ana@exemplo.com"
SENHA = "SenhaCorreta1"


class _Redis:
    """Contadores com validade, controlada por um relógio de teste."""

    def __init__(self) -> None:
        self.data: dict = {}
        self.exp: dict[str, float] = {}
        self.now = 0
        self.fail = False

    def _live(self, key):
        if self.fail:
            raise ConnectionError("Redis offline simulado")
        if self.exp.get(key, float("inf")) <= self.now:
            self.data.pop(key, None)
            self.exp.pop(key, None)
        return self.data.get(key)

    async def eval(self, _script, _n, key, ttl):
        count = (self._live(key) or 0) + 1
        self.data[key] = count
        if count == 1:
            self.exp[key] = self.now + ttl
        return [count, self.exp[key] - self.now]

    async def get(self, key):
        return self._live(key)

    async def ttl(self, key):
        return self.exp[key] - self.now

    async def setex(self, key, ttl, value):
        self.data[key], self.exp[key] = value, self.now + ttl

    async def getdel(self, key):
        value = self._live(key)
        self.data.pop(key, None)
        return value

    async def delete(self, key):
        self.data.pop(key, None)
        self.exp.pop(key, None)

    async def smembers(self, _key):
        return set()

    async def sadd(self, *_args):
        return 1

    async def srem(self, *_args):
        return 1

    async def expire(self, *_args):
        return True


class _Db:
    def __init__(self, user) -> None:
        self.user = user
        self.config = default_settings()

    async def get(self, _model, _id):
        return self.config

    async def execute(self, stmt):
        params = stmt.compile().params.values()
        found = self.user if self.user.email in params or self.user.id in params else None
        return SimpleNamespace(scalar_one_or_none=lambda: found)

    async def commit(self):
        pass


@pytest.fixture
def ctx(monkeypatch):
    redis = _Redis()
    user = SimpleNamespace(
        id="00000000-0000-4000-8000-000000000001",
        nome="Ana",
        email=EMAIL,
        role="user",
        is_active=True,
        password_hash=hash_password(SENHA),
        twofa_enabled=False,
        twofa_totp_secret_enc=None,
    )
    monkeypatch.setattr(auth, "redis_client", redis)
    monkeypatch.setattr(deps, "redis_client", redis)
    monkeypatch.setattr(rate_limiter, "_client", redis)
    monkeypatch.setattr(rate_limiter, "_fail_open", False)
    monkeypatch.setenv("RATE_LIMIT_LOGIN_FAILURES_MAX", "3")
    db = _Db(user)
    app.dependency_overrides[get_db] = lambda: db
    yield SimpleNamespace(redis=redis, user=user)
    app.dependency_overrides.pop(get_db)


def _login(ip: str, password: str = "errada", email: str = EMAIL, **kwargs):
    # Um cliente por chamada: sem cookies herdados
    return TestClient(app, base_url="https://testserver").post(
        "/v1/auth/login", json={"email": email, "password": password}, headers={"X-Real-IP": ip}, **kwargs
    )


@pytest.mark.parametrize(
    ("ip", "expected"),
    [
        ("192.0.2.19", "192.0.2.19"),
        ("2001:db8:1234:5678:1234:56ff:fe78:9abc", "2001:db8:1234:5678::/64"),
        ("2001:db8:1234:5678::1", "2001:db8:1234:5678::/64"),
        ("2001:db8::1", "2001:db8::/64"),
        ("2001:db8:0:0:ffff::1", "2001:db8::/64"),
        ("2001:db8:0:1::1", "2001:db8:0:1::/64"),
        ("::ffff:203.0.113.7", "203.0.113.7"),
        ("", "unknown"),
        (None, "unknown"),
        ("testclient", "testclient"),
    ],
)
def test_ipv6_agrupado_por_64_e_ipv4_inteiro(ip, expected) -> None:
    assert client_network(ip) == expected


def test_trocar_de_endereco_no_mesmo_64_nao_contorna_o_limite(ctx, monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_LOGIN_FAILURES_MAX", "1000")
    assert [_login(f"2001:db8:1:1::{i:x}").status_code for i in range(1, 7)] == [401] * 5 + [429]
    assert _login("2001:db8:1:2::1").status_code == 401
    assert [_login(f"203.0.113.{i}").status_code for i in range(1, 7)] == [401] * 6


def test_login_correto_zera_o_limite_do_mesmo_64(ctx, monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_LOGIN_MAX", "100")
    monkeypatch.setenv("RATE_LIMIT_LOGIN_FAILURES_MAX", "1000")
    for i in range(1, 5):
        assert _login(f"2001:db8:1:1::{i}").status_code == 401
    assert _login("2001:db8:1:1::a", SENHA).status_code == 200
    assert _login("2001:db8:1:1::b").status_code == 401


def test_teto_por_conta_soma_ips_e_termina_sozinho(ctx) -> None:
    for i in range(1, 4):
        assert _login(f"203.0.113.{i}").status_code == 401
    ctx.redis.now = 100
    blocked = _login("203.0.113.50", SENHA)
    assert blocked.status_code == 429
    assert blocked.headers["retry-after"] == "800"
    assert _login("203.0.113.51", email="outra@exemplo.com").status_code == 401

    # Insistir durante o bloqueio não o prolonga
    for i in range(60, 70):
        assert _login(f"203.0.113.{i}").status_code == 429
    ctx.redis.now = 901
    assert _login("203.0.113.50", SENHA).status_code == 200


def test_teto_nao_revela_se_a_conta_existe(ctx) -> None:
    replies = []
    for email in (EMAIL, "ninguem@exemplo.com"):
        for i in range(1, 4):
            _login(f"203.0.113.{i}", email=email)
        replies.append(_login("203.0.113.90", email=email))
    assert [r.status_code for r in replies] == [429, 429]
    assert replies[0].json() == replies[1].json()


def test_ataque_distribuido_nao_impede_o_dono_de_entrar_da_rede_conhecida(ctx) -> None:
    assert _login("2001:db8:aa:1::1", SENHA).status_code == 200
    for i in range(1, 4):
        assert _login(f"203.0.113.{i}").status_code == 401
    assert _login("203.0.113.9", SENHA).status_code == 429
    assert _login("2001:db8:aa:1::beef", SENHA).status_code == 200
    # Entrar não zera a contagem usada contra os demais IPs
    assert _login("203.0.113.9", SENHA).status_code == 429


def test_redefinir_a_senha_libera_a_conta(ctx) -> None:
    import asyncio

    for i in range(1, 4):
        _login(f"203.0.113.{i}")
    assert _login("198.51.100.1", SENHA).status_code == 429
    token = asyncio.run(create_reset_token(ctx.redis, ctx.user.id))
    reset = TestClient(app).post(
        "/v1/auth/reset-password",
        json={"token": token, "new_password": "SenhaNova123"},
        headers={"X-Real-IP": "198.51.100.1"},
    )
    assert reset.status_code == 200
    assert _login("198.51.100.1", "SenhaNova123").status_code == 200


def test_redis_indisponivel_recusa_o_login(ctx) -> None:
    ctx.redis.fail = True
    assert _login("203.0.113.1", SENHA).status_code == 503


def test_login_com_prefixo_troca_os_cookies_antigos_da_raiz(ctx, monkeypatch) -> None:
    monkeypatch.setattr(settings, "BASE_PATH", "/eletrica")
    headers = _login("203.0.113.1", SENHA).headers.get_list("set-cookie")
    assert len(headers) == 4
    assert sum("Path=/eletrica" in h and "Max-Age=28800" in h for h in headers) == 2
    assert sum(h.lower().count("path=/;") and "Max-Age=0" in h for h in headers) == 2
