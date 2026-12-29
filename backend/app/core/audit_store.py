"""Auditoria no banco: fila, proteção contra enxurrada e limpeza por prazo.

Quem registra um evento só o põe em uma fila limitada. Uma única tarefa grava, com a própria sessão: um banco
lento ou com erro não atrasa a requisição nem interfere na transação dela. O log do container recebe todos os
eventos, inclusive os que ficam fora do banco.
"""

import asyncio
import logging
import re
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import delete, inspect, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.audit import set_audit_sink
from app.core.database import AsyncSessionLocal
from app.core.rate_limit import client_network, rate_limiter
from app.models.audit_event import AuditEvent
from app.models.user import User

logger = logging.getLogger("calceletrica.audit_store")

RETENTION_DAYS = 90
PURGE_BATCH = 1000
PURGE_INTERVAL_SECONDS = 6 * 60 * 60
PURGE_RETRY_SECONDS = 10 * 60
QUEUE_SIZE = 2000
WRITE_BATCH = 100

_HOUR = 60 * 60
_DAY = 24 * _HOUR
_REDIS_RETRY_SECONDS = 60
# Acima do limite, só estas contagens de excedentes geram uma linha de resumo
_SUMMARY_AT = frozenset({1, 10, 100, 1_000, 10_000, 100_000, 1_000_000})

_MAX_TEXT = 120
_MAX_DETAILS = 10
_SENSITIVE_KEY = re.compile(
    r"passw|senha|secret|segredo|token|hash|totp|otp|codigo|cookie|authorization|credential|e?mail", re.IGNORECASE
)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")

# Consultar a própria auditoria não deve enchê-la
_LOG_ONLY = frozenset({"admin.audit_view"})
# Pedidos que qualquer visitante pode repetir e que terminam em "success"
_OPEN_EVENTS = frozenset({"auth.password_reset_requested"})
_ACTIVITY_EVENTS = frozenset({"auth.login", "auth.logout", "admin.users_list", "admin.stats_view"})
_ACTIVITY_PREFIXES = ("project.", "profile.")


@dataclass(frozen=True)
class Limits:
    # Linhas por origem e hora; None guarda todas
    per_source_hour: int | None = None
    # Linhas por dia somando todas as origens
    per_day: int | None = None


_EXTERNAL = Limits(per_source_hour=20, per_day=1000)
_ACTIVITY = Limits(per_source_hour=300)
# Contas e configurações: eventos raros, sempre guardados
_KEEP_ALL = Limits()


def limits_for(event_type: str, outcome: str) -> Limits:
    """Falhas e bloqueios podem ser provocados à vontade por quem está de fora."""
    if outcome != "success" or event_type in _OPEN_EVENTS:
        return _EXTERNAL
    if event_type in _ACTIVITY_EVENTS or event_type.startswith(_ACTIVITY_PREFIXES):
        return _ACTIVITY
    return _KEEP_ALL


@dataclass(frozen=True)
class AuditRecord:
    event_type: str
    outcome: str
    ip_address: str | None = None
    actor_user_id: str | None = None
    actor_label: str | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    resource_label: str | None = None
    details: dict[str, Any] = field(default_factory=dict)
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))

    @property
    def limits(self) -> Limits:
        if self.ip_address is None:  # comando executado no servidor
            return _KEEP_ALL
        return limits_for(self.event_type, self.outcome)

    @property
    def source(self) -> str:
        """Rede, para o que vem de fora; conta, para o uso normal."""
        network = client_network(self.ip_address)
        return network if self.limits is _EXTERNAL else self.actor_user_id or network


def mask_email(email: str | None) -> str | None:
    """`ana@exemplo.com` vira `a***@exemplo.com`; None para o que não for um endereço."""
    local, at, domain = (email or "").strip().lower().rpartition("@")
    return clean_text(f"{local[0]}***@{domain}") if at and local and domain else None


def clean_text(value: object) -> str:
    text = "".join(c if c.isprintable() else " " for c in str(value))
    text = _EMAIL.sub(lambda match: f"{match[0][0]}***@{match[0].rpartition('@')[2]}", text)
    return text if len(text) <= _MAX_TEXT else text[: _MAX_TEXT - 1] + "…"


def clean_details(details: dict[str, Any]) -> dict[str, Any] | None:
    """Poucos valores curtos, sem credenciais nem e-mails."""
    cleaned: dict[str, Any] = {}
    for key, value in details.items():
        if len(cleaned) == _MAX_DETAILS:
            break
        if value is None or _SENSITIVE_KEY.search(key):
            continue
        if isinstance(value, bool | int | float):
            cleaned[key] = value
        elif isinstance(value, list | tuple):
            if value:
                cleaned[key] = clean_text(", ".join(str(item) for item in value))
        elif isinstance(value, str):
            cleaned[key] = clean_text(value)
    return cleaned or None


class AuditTableMissingError(Exception):
    """A tabela audit_events ainda não existe, por exemplo antes das migrações."""


async def _require_table(db: AsyncSession) -> None:
    connection = await db.connection()
    if not await connection.run_sync(lambda sync: inspect(sync).has_table(AuditEvent.__tablename__)):
        raise AuditTableMissingError


async def purge_expired(session_factory: async_sessionmaker, now: datetime | None = None) -> int:
    """Apaga os eventos vencidos em lotes, para não prender a tabela por muito tempo."""
    limit = (now or datetime.now(timezone.utc)) - timedelta(days=RETENTION_DAYS)
    expired = select(AuditEvent.id).where(AuditEvent.created_at < limit).limit(PURGE_BATCH)
    async with session_factory() as db:
        await _require_table(db)
    removed = 0
    while True:
        async with session_factory() as db:
            result = await db.execute(
                delete(AuditEvent)
                .where(AuditEvent.id.in_(expired.scalar_subquery()))
                .execution_options(synchronize_session=False)
            )
            await db.commit()
        removed += result.rowcount
        if result.rowcount < PURGE_BATCH:
            return removed


class AuditStore:
    def __init__(self, session_factory: async_sessionmaker = AsyncSessionLocal) -> None:
        self.session_factory = session_factory
        self._queue: deque[AuditRecord] = deque()
        self._memory: dict[str, tuple[int, float]] = {}
        self._redis_retry_at = 0.0
        self._next_purge = 0.0
        self._table_found = False
        self._loop: asyncio.AbstractEventLoop | None = None
        self._wake: asyncio.Event | None = None
        self._task: asyncio.Task | None = None

    # --- Chamado por quem registra o evento -----------------------------------------------

    def receive(self, payload: dict[str, Any], actor_email: str | None, resource_label: str | None) -> None:
        if payload["event"] in _LOG_ONLY:
            return
        outcome = payload["outcome"]
        details = dict(payload["details"])
        if outcome != "success" and payload["path"]:
            details["path"] = payload["path"]
        self.enqueue(
            AuditRecord(
                event_type=payload["event"],
                outcome=outcome,
                ip_address=payload["ip"],
                actor_user_id=payload["actor_id"],
                actor_label=mask_email(actor_email),
                resource_type=payload["resource_type"],
                resource_id=payload["resource_id"],
                resource_label=resource_label,
                details=details,
            )
        )

    def enqueue(self, record: AuditRecord) -> None:
        """Nunca espera. Metade da fila fica reservada para o que não pode ser provocado de fora."""
        size = len(self._queue)
        if record.limits is _EXTERNAL and size >= QUEUE_SIZE // 2:
            return
        if size >= QUEUE_SIZE:
            logger.error("Fila da auditoria cheia: evento %s ficou só no log.", record.event_type)
            return
        self._queue.append(record)
        if self._loop is not None and self._wake is not None:
            self._loop.call_soon_threadsafe(self._wake.set)

    # --- Tarefa de gravação ---------------------------------------------------------------

    def start(self) -> None:
        """Exige um event loop em execução."""
        self._loop = asyncio.get_running_loop()
        self._wake = asyncio.Event()
        self._task = self._loop.create_task(self._run(), name="audit-writer")

    async def stop(self, timeout: float = 5.0) -> None:
        """Grava o que estiver pendente e encerra."""
        task, self._task, self._loop, self._wake = self._task, None, None, None
        if task is None:
            return
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        try:
            await asyncio.wait_for(self.drain(), timeout)
        except TimeoutError:
            logger.error("Auditoria encerrada com %s eventos só no log.", len(self._queue))

    async def _run(self) -> None:
        wake = self._wake
        while True:
            await self._purge_if_due()
            await self.drain()
            try:
                await asyncio.wait_for(wake.wait(), timeout=60)
            except TimeoutError:
                continue
            wake.clear()

    async def drain(self) -> None:
        """Grava tudo o que está na fila. Os comandos de linha a chamam ao terminar."""
        while self._queue:
            batch = [self._queue[i] for i in range(min(WRITE_BATCH, len(self._queue)))]
            try:
                await self._write([(r, extra) for r in batch if (extra := await self._admit(r)) is not None])
            except AuditTableMissingError:
                logger.info("Auditoria só no log: a tabela audit_events ainda não existe (aguardando migrações).")
            except Exception as exc:  # noqa: BLE001 - a tarefa precisa sobreviver a qualquer falha
                # Só o tipo: a mensagem do banco traz os valores da linha
                events = ", ".join(sorted({r.event_type for r in batch}))
                logger.error("Auditoria não gravada no banco (%s): %s", type(exc).__name__, events)
            # Retirados só depois da tentativa: um cancelamento no meio não perde o lote
            for _ in batch:
                self._queue.popleft()

    async def _write(self, items: list[tuple[AuditRecord, dict[str, Any]]]) -> None:
        if not items:
            return
        async with self.session_factory() as db:
            if not self._table_found:
                await _require_table(db)
                self._table_found = True
            ids = {record.actor_user_id for record, _ in items if record.actor_user_id}
            # A conta pode ter sido excluída enquanto o evento esperava
            known = set((await db.scalars(select(User.id).where(User.id.in_(ids)))).all()) if ids else set()
            for record, extra in items:
                db.add(
                    AuditEvent(
                        created_at=record.created_at,
                        event_type=record.event_type[:48],
                        outcome=record.outcome[:16],
                        actor_user_id=record.actor_user_id if record.actor_user_id in known else None,
                        actor_label=record.actor_label,
                        ip_address=clean_text(record.ip_address)[:45] if record.ip_address else None,
                        resource_type=record.resource_type,
                        resource_id=clean_text(record.resource_id)[:64] if record.resource_id else None,
                        resource_label=clean_text(record.resource_label) if record.resource_label else None,
                        details=clean_details({**extra, **record.details}),
                    )
                )
            await db.commit()

    # --- Proteção contra enxurrada --------------------------------------------------------

    async def _count(self, event: str, source: str, ttl_seconds: int) -> int:
        if time.monotonic() >= self._redis_retry_at:
            try:
                result = await rate_limiter.hit("audit", event, source, limit=1, window_seconds=ttl_seconds)
                return result.count
            except Exception:  # noqa: BLE001 - sem Redis, conta na memória
                self._redis_retry_at = time.monotonic() + _REDIS_RETRY_SECONDS
        now = time.monotonic()
        if len(self._memory) > 10_000:
            self._memory.clear()
        count, expires = self._memory.get(f"{event}:{source}", (0, 0.0))
        if expires <= now:
            count, expires = 0, now + ttl_seconds
        self._memory[f"{event}:{source}"] = (count + 1, expires)
        return count + 1

    async def _admit(self, record: AuditRecord) -> dict[str, Any] | None:
        """None descarta o evento. Uma linha que representa os descartados recebe o resumo nos detalhes."""
        limits = record.limits
        event = f"{record.event_type}:{record.outcome}"
        extra: dict[str, Any] = {}
        checks = (
            (limits.per_source_hour, record.source, _HOUR, "source"),
            (limits.per_day, "*", _DAY, "all"),
        )
        for limit, source, window, scope in checks:
            if limit is None:
                continue
            excess = await self._count(event, source, window) - limit
            if excess > 0:
                if excess not in _SUMMARY_AT:
                    return None
                extra = {"suppressed": excess, "suppressed_scope": scope}
        return extra

    # --- Prazo de guarda ------------------------------------------------------------------

    async def _purge_if_due(self) -> None:
        if time.monotonic() < self._next_purge:
            return
        self._next_purge = time.monotonic() + PURGE_RETRY_SECONDS
        try:
            removed = await purge_expired(self.session_factory)
        except AuditTableMissingError:
            logger.info("Limpeza da auditoria adiada: a tabela audit_events ainda não existe (aguardando migrações).")
        except Exception as exc:  # noqa: BLE001 - a tarefa precisa sobreviver a qualquer falha
            logger.error("Limpeza da auditoria não executada (%s).", type(exc).__name__)
        else:
            self._next_purge = time.monotonic() + PURGE_INTERVAL_SECONDS
            if removed:
                logger.info("Auditoria: %s eventos com mais de %s dias removidos.", removed, RETENTION_DAYS)


audit_store = AuditStore()
set_audit_sink(audit_store.receive)
