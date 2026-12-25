import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Response

from app.core.config import settings

ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)
_DUMMY_PASSWORD_HASH = ph.hash("dummy-timing-equalization-password-placeholder")


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return ph.verify(hashed, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def verify_dummy_password(password: str) -> None:
    """Equaliza o tempo de verificação quando o e-mail não existe."""
    try:
        ph.verify(_DUMMY_PASSWORD_HASH, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        pass


def needs_rehash(hashed: str) -> bool:
    try:
        return ph.check_needs_rehash(hashed)
    except Exception:
        return False


def hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode()).hexdigest()


def generate_reset_token() -> tuple[str, str, datetime]:
    """Retorna (token_em_texto_para_email, hash_para_armazenar, expiracao)."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_reset_token(raw_token)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.RESET_TOKEN_EXPIRE_MINUTES)
    return raw_token, token_hash, expires_at


def _expire_session_cookies(response: Response, path: str) -> None:
    response.delete_cookie("session_id", path=path, secure=True, httponly=True, samesite="lax")
    response.delete_cookie("csrf_token", path=path, secure=True, httponly=False, samesite="lax")


def _expire_root_cookies(response: Response) -> None:
    """Remove os cookies de quando o sistema ficava na raiz: enviados junto, prevaleceriam sobre os do prefixo."""
    if settings.BASE_PATH:
        _expire_session_cookies(response, "/")


def set_session_cookies(response: Response, session_token: str) -> str:
    csrf_token = secrets.token_urlsafe(32)
    path = settings.BASE_PATH or "/"
    _expire_root_cookies(response)
    response.set_cookie(
        key="session_id",
        value=session_token,
        httponly=True,
        secure=True,
        samesite="lax",
        max_age=60 * 60 * 8,
        path=path,
    )
    response.set_cookie(
        key="csrf_token",
        value=csrf_token,
        httponly=False,  # Lido pelo frontend para enviar no header X-CSRF-Token
        secure=True,
        samesite="lax",
        max_age=60 * 60 * 8,
        path=path,
    )
    return csrf_token


def clear_session_cookies(response: Response) -> None:
    _expire_root_cookies(response)
    _expire_session_cookies(response, settings.BASE_PATH or "/")


def verify_csrf(cookie_token: str | None, header_token: str | None) -> bool:
    if not cookie_token or not header_token:
        return False
    return hmac.compare_digest(cookie_token, header_token)
