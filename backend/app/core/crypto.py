"""Criptografia em repouso para segredos gravados no banco, com chave derivada do SECRET_KEY."""

import base64
import logging
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import settings

logger = logging.getLogger("calceletrica.security")


@lru_cache(maxsize=1)
def _fernet() -> Fernet:
    key = HKDF(algorithm=SHA256(), length=32, salt=None, info=b"calceletrica:secrets-at-rest:v1").derive(
        settings.SECRET_KEY.encode()
    )
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt_secret(value: str | None) -> str | None:
    """Retorna None se não houver valor ou se o SECRET_KEY tiver mudado desde a gravação."""
    if not value:
        return None
    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        logger.error("Segredo salvo não pôde ser descriptografado. O SECRET_KEY foi alterado?")
        return None
