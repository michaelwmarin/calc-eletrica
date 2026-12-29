"""Consulta da auditoria pelo administrador."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import enforce_csrf, require_admin
from app.core.audit import log_audit_event
from app.core.database import get_db
from app.models.audit_event import AuditEvent
from app.models.user import User
from app.schemas.audit import AuditEventResponse, AuditPage, AuditSearch

router = APIRouter(prefix="/v1/admin/audit-events", tags=["admin"], dependencies=[Depends(require_admin)])


@router.post("/search", response_model=AuditPage, dependencies=[Depends(enforce_csrf)])
async def search_audit_events(
    payload: AuditSearch,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Mais recentes primeiro. É um POST para que o e-mail ou o IP procurado não fique na URL."""
    filters = [AuditEvent.created_at >= datetime.now(timezone.utc) - timedelta(days=payload.days)]
    if payload.event_type:
        filters.append(AuditEvent.event_type == payload.event_type)
    if payload.outcome:
        filters.append(AuditEvent.outcome == payload.outcome)
    if payload.q:
        columns = (
            User.nome,
            User.email,
            AuditEvent.actor_label,
            AuditEvent.ip_address,
            AuditEvent.resource_label,
            AuditEvent.resource_id,
        )
        filters.append(or_(*(column.icontains(payload.q, autoescape=True) for column in columns)))

    joined = (
        select(AuditEvent, User.nome, User.email)
        .outerjoin(User, User.id == AuditEvent.actor_user_id)
        .where(*filters)
    )
    total = (await db.execute(select(func.count()).select_from(joined.subquery()))).scalar_one()
    rows = await db.execute(
        joined.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .offset((payload.page - 1) * payload.page_size)
        .limit(payload.page_size)
    )
    items = [
        AuditEventResponse(
            id=event.id,
            created_at=event.created_at,
            event_type=event.event_type,
            outcome=event.outcome,
            actor_name=name,
            actor_email=email,
            actor_label=event.actor_label,
            ip_address=event.ip_address,
            resource_type=event.resource_type,
            resource_id=event.resource_id,
            resource_label=event.resource_label,
            details=event.details,
        )
        for event, name, email in rows.all()
    ]
    log_audit_event(
        "admin.audit_view",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        details={"page": payload.page, "days": payload.days, "filtered": bool(payload.q), "returned": len(items)},
    )
    return AuditPage(items=items, total=total, page=payload.page, page_size=payload.page_size)
