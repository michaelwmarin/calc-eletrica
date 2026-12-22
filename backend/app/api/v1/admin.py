import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import enforce_csrf, require_admin, revoke_other_user_sessions
from app.core.audit import log_audit_event
from app.core.database import get_db
from app.models.project import Project
from app.models.user import User

router = APIRouter(
    prefix="/v1/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)


class AdminUserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: str
    nome: str
    email: str
    role: str
    is_active: bool
    created_at: datetime


class AdminUserStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: bool


@router.get("/stats")
async def admin_stats(
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    active_users = (
        await db.execute(select(func.count(User.id)).where(User.is_active.is_(True)))
    ).scalar_one()
    total_projects = (await db.execute(select(func.count(Project.id)))).scalar_one()

    log_audit_event(
        "admin.stats_view",
        outcome="success",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
    )
    return {
        "total_users": total_users,
        "active_users": active_users,
        "total_projects": total_projects,
    }


@router.get("/users", response_model=list[AdminUserSummary])
async def list_users(
    request: Request,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).order_by(User.created_at.desc()).offset(offset).limit(limit)
    users = (await db.execute(stmt)).scalars().all()

    log_audit_event(
        "admin.users_list",
        outcome="success",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        details={"limit": limit, "offset": offset, "returned": len(users)},
    )
    return users


@router.patch(
    "/users/{user_id}/active",
    response_model=AdminUserSummary,
    dependencies=[Depends(enforce_csrf)],
)
async def set_user_active_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é permitido desativar a própria conta administradora.",
        )

    stmt = select(User).where(User.id == user_id)
    target = (await db.execute(stmt)).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")

    target.is_active = payload.is_active
    await db.commit()
    await db.refresh(target)

    revoked = 0
    if not payload.is_active:
        revoked = await revoke_other_user_sessions(target.id)

    log_audit_event(
        "admin.user_status_change",
        outcome="success",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        resource_type="user",
        resource_id=target.id,
        details={"is_active": target.is_active, "revoked_sessions": revoked},
        level=logging.WARNING,
    )
    return target

