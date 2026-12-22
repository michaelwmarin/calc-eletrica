import logging

import pyotp
import segno
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import enforce_csrf, get_current_user, redis_client
from app.core.audit import log_audit_event
from app.core.crypto import encrypt_secret
from app.core.database import get_db
from app.core.rate_limit import (
    enforce_2fa_send_rate_limit,
    enforce_2fa_verify_rate_limit,
    enforce_profile_password_rate_limit,
)
from app.core.security import verify_password
from app.models.system_settings import SystemSettings
from app.models.user import User
from app.schemas.auth import TwoFactorCode, TwoFactorDisable
from app.services import twofa
from app.services.system_settings import get_system_settings


async def require_twofa_enabled(db: AsyncSession = Depends(get_db)) -> SystemSettings:
    config = await get_system_settings(db)
    if not config.twofa_enabled:
        raise HTTPException(status_code=403, detail="Autenticação em dois fatores desativada pelo administrador.")
    return config


router = APIRouter(prefix="/v1/profile/2fa", tags=["2fa"])


async def _load_user(db: AsyncSession, user_id: str) -> User:
    return (await db.execute(select(User).where(User.id == user_id))).scalar_one()


@router.get("")
async def twofa_status(
    user: User = Depends(get_current_user),
    config: SystemSettings = Depends(require_twofa_enabled),
):
    return {
        "active": twofa.active_method(config, user) is not None,
        "method": config.twofa_provider,
        "required": config.twofa_enforce_admin and user.role == "admin",
    }


@router.post("/setup", dependencies=[Depends(enforce_csrf)])
async def twofa_setup(
    request: Request,
    user: User = Depends(get_current_user),
    config: SystemSettings = Depends(require_twofa_enabled),
):
    await enforce_2fa_send_rate_limit(request, user.id)
    if user.twofa_enabled and twofa.active_method(config, user):
        raise HTTPException(status_code=409, detail="A verificação em duas etapas já está ativa.")

    if config.twofa_provider == twofa.TOTP:
        secret = pyotp.random_base32()
        await twofa.save_setup(redis_client, user.id, twofa.TOTP, secret_enc=encrypt_secret(secret))
        uri = twofa.totp_uri(secret, user.email)
        return {
            "method": twofa.TOTP,
            "secret": secret,
            "qr_code": segno.make(uri, error="m").svg_data_uri(scale=4, border=2),
        }

    try:
        code_hash = await twofa.deliver_code(config, user)
    except twofa.DeliveryError:
        raise HTTPException(status_code=503, detail="Não foi possível enviar o código. Fale com o administrador.")
    await twofa.save_setup(redis_client, user.id, config.twofa_provider, code_hash=code_hash)
    return {"method": config.twofa_provider}


@router.post("/confirm", dependencies=[Depends(enforce_csrf)])
async def twofa_confirm(
    payload: TwoFactorCode,
    request: Request,
    user: User = Depends(get_current_user),
    config: SystemSettings = Depends(require_twofa_enabled),
    db: AsyncSession = Depends(get_db),
):
    await enforce_2fa_verify_rate_limit(request, user.id)
    entry = await twofa.get_setup(redis_client, user.id)
    if not entry or entry["method"] != config.twofa_provider:
        raise HTTPException(status_code=400, detail="A ativação expirou. Comece novamente.")
    if not await twofa.verify_code(redis_client, user.id, entry, entry["secret_enc"], payload.code):
        log_audit_event(
            "auth.2fa_enabled",
            outcome="failure",
            actor_id=user.id,
            actor_email=user.email,
            request=request,
            details={"reason": "invalid_code"},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=400, detail="Código inválido.")

    await twofa.clear_setup(redis_client, user.id)
    db_user = await _load_user(db, user.id)
    db_user.twofa_enabled = True
    if entry["secret_enc"]:
        db_user.twofa_totp_secret_enc = entry["secret_enc"]
    await db.commit()
    log_audit_event(
        "auth.2fa_enabled",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        details={"method": entry["method"]},
    )
    return {"active": True}


@router.post("/disable", dependencies=[Depends(enforce_csrf)])
async def twofa_disable(
    payload: TwoFactorDisable,
    request: Request,
    user: User = Depends(get_current_user),
    config: SystemSettings = Depends(require_twofa_enabled),
    db: AsyncSession = Depends(get_db),
):
    if config.twofa_enforce_admin and user.role == "admin":
        raise HTTPException(status_code=403, detail="A verificação em duas etapas é obrigatória para administradores.")
    await enforce_profile_password_rate_limit(request, user.id)
    db_user = await _load_user(db, user.id)
    if not verify_password(payload.password, db_user.password_hash):
        log_audit_event(
            "auth.2fa_disabled",
            outcome="failure",
            actor_id=user.id,
            actor_email=user.email,
            request=request,
            details={"reason": "invalid_password"},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=400, detail="Senha incorreta.")
    db_user.twofa_enabled = False
    db_user.twofa_totp_secret_enc = None
    await db.commit()
    log_audit_event("auth.2fa_disabled", actor_id=user.id, actor_email=user.email, request=request)
    return {"active": False}
