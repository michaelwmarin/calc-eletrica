import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    enforce_csrf,
    get_current_user,
    redis_client,
    register_user_session,
    unregister_user_session,
)
from app.core.audit import extract_request_meta, log_audit_event
from app.core.database import get_db
from app.core.rate_limit import (
    enforce_login_rate_limit,
    enforce_register_rate_limit,
    rate_limiter,
)
from app.core.security import (
    clear_session_cookies,
    hash_password,
    needs_rehash,
    set_session_cookies,
    verify_dummy_password,
    verify_password,
)
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, UserResponse

router = APIRouter(prefix="/v1/auth", tags=["auth"])
SESSION_TTL_SECONDS = 60 * 60 * 8

rate_limiter.set_client(redis_client)


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    await enforce_register_rate_limit(request, email=email_norm)

    exists = await db.execute(select(User).where(User.email == email_norm))
    if exists.scalar_one_or_none():
        log_audit_event(
            "auth.register",
            outcome="failure",
            actor_email=email_norm,
            request=request,
            details={"reason": "email_exists"},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=409, detail="E-mail já cadastrado.")

    user = User(
        nome=payload.nome.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role="user",
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    log_audit_event(
        "auth.register",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return user


@router.post("/login", response_model=UserResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    await enforce_login_rate_limit(request, email=email_norm)

    result = await db.execute(select(User).where(User.email == email_norm))
    user = result.scalar_one_or_none()
    if user:
        password_ok = verify_password(payload.password, user.password_hash)
    else:
        verify_dummy_password(payload.password)
        password_ok = False

    if not user or not user.is_active or not password_ok:
        reason = (
            "user_not_found"
            if not user
            else ("inactive_user" if not user.is_active else "invalid_password")
        )
        log_audit_event(
            "auth.login",
            outcome="failure",
            actor_id=user.id if user else None,
            actor_email=email_norm,
            request=request,
            details={"reason": reason},
            level=logging.WARNING,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha incorretos.",
        )

    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        await db.commit()

    ip = extract_request_meta(request).get("ip") or "unknown"
    await rate_limiter.reset("login", "ip_id", f"{ip}|{email_norm}")

    old_session = request.cookies.get("session_id")
    if old_session:
        old_uid = await redis_client.get(f"session:{old_session}")
        await unregister_user_session(old_uid, old_session)

    session_token = secrets.token_urlsafe(32)
    await register_user_session(user.id, session_token, SESSION_TTL_SECONDS)
    set_session_cookies(response, session_token)

    log_audit_event(
        "auth.login",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return user


@router.post("/logout", dependencies=[Depends(enforce_csrf)])
async def logout(request: Request, response: Response):
    session_token = request.cookies.get("session_id")
    actor_id = None
    if session_token:
        actor_id = await redis_client.get(f"session:{session_token}")
        await unregister_user_session(actor_id, session_token)
    clear_session_cookies(response)
    log_audit_event(
        "auth.logout",
        outcome="success",
        actor_id=actor_id,
        request=request,
    )
    return {"status": "ok"}


@router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(get_current_user)):
    return user

