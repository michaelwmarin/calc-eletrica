import logging

from app.core.audit import get_audit_logger


def audit_to_container_log() -> None:
    """Envia a auditoria ao log do container, e não ao terminal de quem executa o comando."""
    try:
        stream = open("/proc/1/fd/2", "w", encoding="utf-8")
    except OSError:
        return
    for handler in get_audit_logger().handlers:
        if type(handler) is logging.StreamHandler:
            handler.setStream(stream)
