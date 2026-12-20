from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import enforce_csrf, get_current_user
from app.core.audit import log_audit_event
from app.core.database import get_db
from app.models.user import User

router = APIRouter(prefix="/v1/profile", tags=["profile"])


class RtProfileUpdate(BaseModel):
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
