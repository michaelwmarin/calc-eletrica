"""Formato único dos logs do backend: data em UTC, nível, origem e mensagem, sem credenciais nem e-mails."""

import logging
import re
from datetime import datetime, timezone

_REDACTIONS = (
    # Senha em endereços de conexão, como postgresql://usuario:senha@host
    (re.compile(r"(://)[^/\s@]*@"), r"\1[credenciais omitidas]@"),
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[e-mail omitido]"),
)


class RedactingFormatter(logging.Formatter):
    def __init__(self) -> None:
        super().__init__("%(asctime)s %(levelname)s %(name)s: %(message)s")

    def formatTime(self, record: logging.LogRecord, datefmt: str | None = None) -> str:
        return datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds")

    def format(self, record: logging.LogRecord) -> str:
        """Atua no texto final, que inclui o traceback e a mensagem do banco."""
        text = super().format(record)
        for pattern, replacement in _REDACTIONS:
            text = pattern.sub(replacement, text)
        return text


class DropQueryString(logging.Filter):
    """O log de acesso do uvicorn traz o caminho com a consulta, que pode ter tokens e buscas por e-mail."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) == 5 and isinstance(args[2], str):
            record.args = (*args[:2], args[2].partition("?")[0], *args[3:])
        return True


def configure_logging() -> None:
    """Chamada ao importar a aplicação, depois de o uvicorn montar os próprios loggers."""
    root = logging.getLogger()
    if not any(isinstance(handler.formatter, RedactingFormatter) for handler in root.handlers):
        handler = logging.StreamHandler()
        handler.setFormatter(RedactingFormatter())
        root.addHandler(handler)
    # Só os módulos do sistema: em INFO, bibliotecas como o httpx registram os endereços que acessam
    logging.getLogger("calceletrica").setLevel(logging.INFO)
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        logger = logging.getLogger(name)
        logger.handlers.clear()
        logger.propagate = True
    access = logging.getLogger("uvicorn.access")
    if not any(isinstance(item, DropQueryString) for item in access.filters):
        access.addFilter(DropQueryString())
