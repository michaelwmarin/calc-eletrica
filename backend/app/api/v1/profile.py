import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    enforce_csrf,
    get_current_user,
    redis_client,
    revoke_other_user_sessions,
)
from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.rate_limit import enforce_profile_password_rate_limit, rate_limiter
from app.core.security import hash_password, verify_password
from app.models.user import User
from app.schemas.auth import PasswordUpdate, ProfileNameUpdate, UserResponse

router = APIRouter(prefix="/v1/profile", tags=["profile"])
rate_limiter.set_client(redis_client)


class RtProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rt_nome: str | None = Field(default=None, max_length=120)
    rt_registro: str | None = Field(default=None, max_length=60)


class RtProfileResponse(BaseModel):
    rt_nome: str | None = None
    rt_registro: str | None = None


def clean_optional_rt(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


@router.put("/me", response_model=UserResponse, dependencies=[Depends(enforce_csrf)])
async def update_me(
    payload: ProfileNameUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).where(User.id == user.id)
    db_user = (await db.execute(stmt)).scalar_one()
    db_user.nome = payload.nome.strip()
    await db.commit()
    await db.refresh(db_user)

    log_audit_event(
        "profile.update",
        outcome="success",
        actor_id=db_user.id,
        actor_email=db_user.email,
        request=request,
    )
    return db_user


@router.put("/password", dependencies=[Depends(enforce_csrf)])
async def update_password(
    payload: PasswordUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await enforce_profile_password_rate_limit(request, user.id)

    stmt = select(User).where(User.id == user.id)
    db_user = (await db.execute(stmt)).scalar_one()
    if not verify_password(payload.current_password, db_user.password_hash):
        log_audit_event(
            "profile.password_change",
            outcome="failure",
            actor_id=db_user.id,
            actor_email=db_user.email,
            request=request,
            details={"reason": "invalid_current_password"},
            level=logging.WARNING,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Senha atual incorreta.",
        )

    db_user.password_hash = hash_password(payload.new_password)
    await db.commit()

    current_session = request.cookies.get("session_id")
    revoked = await revoke_other_user_sessions(db_user.id, keep_session_token=current_session)

    log_audit_event(
        "profile.password_change",
        outcome="success",
        actor_id=db_user.id,
        actor_email=db_user.email,
        request=request,
        details={"revoked_other_sessions": revoked},
    )
    return {"status": "ok"}


@router.get("/rt", response_model=RtProfileResponse)
async def get_rt_profile(user: User = Depends(get_current_user)):
    return RtProfileResponse(rt_nome=user.rt_nome, rt_registro=user.rt_registro)


@router.put("/rt", response_model=RtProfileResponse, dependencies=[Depends(enforce_csrf)])
async def update_rt_profile(
    payload: RtProfileUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).where(User.id == user.id)
    db_user = (await db.execute(stmt)).scalar_one()

    db_user.rt_nome = clean_optional_rt(payload.rt_nome)
    db_user.rt_registro = clean_optional_rt(payload.rt_registro)
    await db.commit()
    await db.refresh(db_user)

    log_audit_event(
        "profile.rt_update",
        outcome="success",
        actor_id=db_user.id,
        actor_email=db_user.email,
        request=request,
        details={
            "has_rt_nome": bool(db_user.rt_nome),
            "has_rt_registro": bool(db_user.rt_registro),
        },
    )
    return RtProfileResponse(rt_nome=db_user.rt_nome, rt_registro=db_user.rt_registro)

