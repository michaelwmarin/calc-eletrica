from __future__ import annotations

from http.cookies import SimpleCookie
from types import SimpleNamespace

import pytest
from fastapi import Response
from pydantic import ValidationError

from app.core.config import Settings, normalize_base_path, settings
from app.core.security import clear_session_cookies, set_session_cookies
from app.services.password_reset import build_reset_link

NAMES = {"session_id", "csrf_token"}


def _cookies(response: Response) -> list[SimpleNamespace]:
    found = []
    for header, value in response.raw_headers:
        if header == b"set-cookie":
            for name, morsel in SimpleCookie(value.decode()).items():
                found.append(
                    SimpleNamespace(
                        name=name,
                        value=morsel.value,
                        path=morsel["path"],
                        expired=morsel["max-age"] == "0",
                        secure=bool(morsel["secure"]),
                        httponly=bool(morsel["httponly"]),
                    )
                )
    return found


def _names(cookies, *, path: str, expired: bool) -> set[str]:
    return {c.name for c in cookies if c.path == path and c.expired is expired}


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("", ""), ("/", ""), ("  ", ""), ("eletrica", "/eletrica"), ("/eletrica/", "/eletrica"), ("/apps/eletrica", "/apps/eletrica")],
)
def test_base_path_normalizado(raw, expected) -> None:
    assert normalize_base_path(raw) == expected


@pytest.mark.parametrize(
    "raw", ["/a?b=1", "/a#b", "/a b", "/a//b", "/../a", "/a/..", "/a;Path=/", "/a\r\nX: y", "https://x.com/a", "/a%2f"]
)
def test_base_path_invalido_e_recusado(raw) -> None:
    with pytest.raises(ValueError):
        normalize_base_path(raw)


def test_config_usa_raiz_por_padrao_e_valida(monkeypatch) -> None:
    monkeypatch.delenv("BASE_PATH", raising=False)
    assert Settings(_env_file=None).BASE_PATH == ""
    assert Settings(_env_file=None, BASE_PATH="eletrica/").BASE_PATH == "/eletrica"
    with pytest.raises(ValidationError):
        Settings(_env_file=None, BASE_PATH="/a?b")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, BASE_PATH="/eletrica", APP_PUBLIC_URL="https://calc.exemplo.com/eletrica")


def test_na_raiz_cookies_e_link_continuam_iguais(monkeypatch) -> None:
    monkeypatch.setattr(settings, "BASE_PATH", "")
    login, logout = Response(), Response()
    set_session_cookies(login, "tok")
    clear_session_cookies(logout)

    assert len(_cookies(login)) == 2
    assert _names(_cookies(login), path="/", expired=False) == NAMES
    assert len(_cookies(logout)) == 2
    assert _names(_cookies(logout), path="/", expired=True) == NAMES
    assert build_reset_link("https://calc.exemplo.com/", "t") == "https://calc.exemplo.com/redefinir-senha?token=t"


def test_com_prefixo_cookies_e_link_usam_o_prefixo_e_expiram_os_da_raiz(monkeypatch) -> None:
    monkeypatch.setattr(settings, "BASE_PATH", "/eletrica")
    login, logout = Response(), Response()
    set_session_cookies(login, "tok")
    clear_session_cookies(logout)

    cookies = _cookies(login)
    assert len(cookies) == 4
    assert _names(cookies, path="/eletrica", expired=False) == NAMES
    assert _names(cookies, path="/", expired=True) == NAMES
    assert all(c.secure for c in cookies)
    assert all(c.httponly == (c.name == "session_id") for c in cookies)

    assert len(_cookies(logout)) == 4
    for path in ("/", "/eletrica"):
        assert _names(_cookies(logout), path=path, expired=True) == NAMES
    assert build_reset_link("https://calc.exemplo.com", "t") == "https://calc.exemplo.com/eletrica/redefinir-senha?token=t"
