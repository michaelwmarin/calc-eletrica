from __future__ import annotations

import hmac
from urllib.parse import urlparse

from fastapi import Request

from app.core.config import settings


def normalize_origin(raw: str | None) -> str | None:
    """Normaliza uma origem (scheme://host[:port]) removendo portas padrão e rejeitando formatos inválidos."""
    if not raw:
        return None
    cleaned = raw.strip()
    if not cleaned or any(ord(ch) <= 32 for ch in cleaned):
        return None

    try:
        parsed = urlparse(cleaned)
        port = parsed.port
    except ValueError:
        return None

    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        return None
    if not parsed.hostname:
        return None
    if parsed.path or parsed.params or parsed.query or parsed.fragment:
        return None
    if parsed.username is not None or parsed.password is not None:
        return None

    host = parsed.hostname.lower()
    if ":" in host:
        host = f"[{host}]"

    if (scheme == "https" and port == 443) or (scheme == "http" and port == 80):
        port = None

    return f"{scheme}://{host}:{port}" if port is not None else f"{scheme}://{host}"


def get_expected_same_origin(request: Request) -> str | None:
    """Deriva a origem esperada a partir de X-Forwarded-Proto e X-Forwarded-Host enviados pelo Nginx."""
    raw_proto = request.headers.get("x-forwarded-proto")
    raw_host = request.headers.get("x-forwarded-host")
    if not raw_proto or not raw_host:
        return None

    proto = raw_proto.split(",")[0].strip().lower()
    host = raw_host.split(",")[0].strip()
    if proto not in ("http", "https"):
        return None
    if settings.APP_ENV == "production" and proto != "https":
        return None
    if not host or any(ch in host for ch in ("/", "\\", "@", " ", "\t", "\r", "\n")):
        return None

    return normalize_origin(f"{proto}://{host}")


def is_origin_allowed(request: Request, origin: str | None) -> bool:
    """Permite origens explicitamente configuradas em CORS_ORIGINS ou mesma origem via proxy."""
    norm_origin = normalize_origin(origin)
    if not norm_origin:
        return False

    for allowed in settings.cors_origins:
        norm_allowed = normalize_origin(allowed)
        if norm_allowed and hmac.compare_digest(norm_origin, norm_allowed):
            return True

    if settings.ALLOW_SAME_ORIGIN:
        expected = get_expected_same_origin(request)
        if expected and hmac.compare_digest(norm_origin, expected):
            return True

    return False


def get_public_base_url(request: Request, configured: str = "") -> str | None:
    """Endereço base para links enviados por e-mail.

    Usa o endereço salvo no painel e, depois, o do .env. Sem PUBLIC_APP_URL, ou com o padrão
    https://localhost, o endereço vem do Host da requisição, que o cliente controla:
    defina PUBLIC_APP_URL sempre que o SMTP estiver ativo.
    """
    return configured or settings.configured_public_url or get_expected_same_origin(request)
