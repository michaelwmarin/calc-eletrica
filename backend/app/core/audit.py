from __future__ import annotations

import hashlib
import json
import logging
import os
from collections.abc import Callable
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

AUDIT_LOGGER_NAME = "calceletrica.audit"
_logger = logging.getLogger("calceletrica.api")

_SENSITIVE_EXACT = {
    "password",
    "senha",
    "hashed_password",
    "password_hash",
    "token",
    "access_token",
    "refresh_token",
    "csrf_token",
    "authorization",
    "cookie",
    "set-cookie",
    "secret",
    "secret_key",
    "api_key",
    "x-api-key",
}


def _hash_short(value: str | None) -> str | None:
    if not value:
        return None
    normalized = value.strip().lower().encode("utf-8")
    return hashlib.sha256(normalized).hexdigest()[:16]


def _is_sensitive_key(key: str) -> bool:
    kl = key.strip().lower()
    return (
        kl in _SENSITIVE_EXACT
        or "password" in kl
        or "senha" in kl
        or "secret" in kl
    )


def sanitize_details(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {
            str(k): ("[REDACTED]" if _is_sensitive_key(str(k)) else sanitize_details(v))
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [sanitize_details(item) for item in obj]
    if isinstance(obj, tuple):
        return [sanitize_details(item) for item in obj]
    return obj


class _JsonAuditFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = getattr(record, "audit_payload", None)
        if not isinstance(payload, dict):
            payload = {"event": "log", "message": record.getMessage()}
        entry = {
            "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            **payload,
        }
        return json.dumps(entry, ensure_ascii=False, default=str)


# Recebe cada evento já sanitizado, o e-mail do autor e o nome do recurso. Definido por core/audit_store.py
_sink: Callable[[dict[str, Any], str | None, str | None], None] | None = None


def set_audit_sink(sink: Callable[[dict[str, Any], str | None, str | None], None]) -> None:
    global _sink
    _sink = sink


def get_audit_logger() -> logging.Logger:
    logger = logging.getLogger(AUDIT_LOGGER_NAME)
    if logger.handlers:
        return logger

    level_name = os.getenv("AUDIT_LOG_LEVEL", "INFO").upper()
    logger.setLevel(getattr(logging, level_name, logging.INFO))
    logger.propagate = False

    formatter = _JsonAuditFormatter()

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    logger.addHandler(stream_handler)

    log_file = os.getenv("AUDIT_LOG_FILE", "").strip()
    if log_file:
        path = Path(log_file)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            file_handler = RotatingFileHandler(
                path,
                maxBytes=10 * 1024 * 1024,
                backupCount=5,
                encoding="utf-8",
            )
        except OSError as exc:
            # O arquivo é opcional: um caminho sem permissão não pode derrubar o login nem as ações auditadas
            _logger.error(
                "AUDIT_LOG_FILE não pode ser gravado (%s em %s). A auditoria continua somente no log do container.",
                type(exc).__name__,
                log_file,
            )
        else:
            file_handler.setFormatter(formatter)
            logger.addHandler(file_handler)

    return logger


def extract_request_meta(request: Any) -> dict[str, str | None]:
    if request is None:
        return {"ip": None, "method": None, "path": None, "user_agent": None}

    headers = getattr(request, "headers", {}) or {}
    trust_proxy = os.getenv("TRUST_PROXY_HEADERS", "true").lower() in ("1", "true", "yes")
    ip: str | None = None

    if trust_proxy:
        real_ip = headers.get("x-real-ip")
        xff = headers.get("x-forwarded-for")
        if real_ip:
            ip = str(real_ip).strip()
        elif xff:
            ip = str(xff).split(",")[0].strip()

    if not ip:
        client = getattr(request, "client", None)
        ip = getattr(client, "host", None) if client else None

    url = getattr(request, "url", None)
    path = getattr(url, "path", None) if url else None
    ua = headers.get("user-agent")
    ua_clean = str(ua)[:160] if ua else None

    return {
        "ip": ip,
        "method": getattr(request, "method", None),
        "path": path,
        "user_agent": ua_clean,
    }


def log_audit_event(
    event: str,
    *,
    outcome: str = "success",
    actor_id: str | int | None = None,
    actor_email: str | None = None,
    resource_type: str | None = None,
    resource_id: str | int | None = None,
    resource_label: str | None = None,
    request: Any = None,
    details: dict[str, Any] | None = None,
    level: int = logging.INFO,
) -> dict[str, Any]:
    """`resource_label` é um nome para a tela de auditoria: vai para o banco, e não para o log."""
    mask_email = os.getenv("AUDIT_MASK_EMAIL", "true").lower() in ("1", "true", "yes")
    meta = extract_request_meta(request)

    payload: dict[str, Any] = {
        "event": event,
        "outcome": outcome,
        "actor_id": str(actor_id) if actor_id is not None else None,
        "actor_email_hash": _hash_short(actor_email),
        **meta,
        "resource_type": resource_type,
        "resource_id": str(resource_id) if resource_id is not None else None,
        "details": sanitize_details(details or {}),
    }
    if not mask_email and actor_email:
        payload["actor_email"] = actor_email.strip().lower()

    get_audit_logger().log(level, event, extra={"audit_payload": payload})
    if _sink is not None:
        _sink(payload, actor_email, resource_label)
    return payload
