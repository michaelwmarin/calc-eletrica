import logging
import secrets

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    enforce_csrf,
    enforce_origin,
    get_current_user,
    redis_client,
    register_user_session,
    revoke_other_user_sessions,
    unregister_user_session,
)
from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.origin import get_public_base_url
from app.core.rate_limit import (
    enforce_2fa_send_rate_limit,
    enforce_2fa_verify_rate_limit,
    enforce_forgot_password_rate_limit,
    enforce_login_rate_limit,
    enforce_register_rate_limit,
    enforce_reset_password_rate_limit,
    rate_limiter,
    record_login_failure,
    remember_login_network,
    reset_login_limits,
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
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TwoFactorChallenge,
    TwoFactorVerify,
    UserResponse,
)
from app.services import twofa
from app.services.accounts import EmailAlreadyRegisteredError, create_account
from app.services.password_reset import consume_reset_token, send_reset_link
from app.services.legal import effective_legal, get_legal_settings
from app.services.system_settings import (
    get_smtp_config,
    get_system_settings,
    public_registration_allowed,
    smtp_source,
)

router = APIRouter(prefix="/v1/auth", tags=["auth"])
SESSION_TTL_SECONDS = 60 * 60 * 8
FORGOT_PASSWORD_MESSAGE = "Se o e-mail estiver cadastrado, enviaremos as instruções de redefinição."

rate_limiter.set_client(redis_client)
SMTP_UNAVAILABLE_MESSAGE = (
    "O envio de e-mail não está configurado. Entre em contato com o administrador para redefinir sua senha."
)


@router.get("/capabilities")
async def capabilities(db: AsyncSession = Depends(get_db)):
    config = await get_system_settings(db)
    return {
        "smtp_configured": smtp_source(config) is not None,
        "twofa_enabled": config.twofa_enabled,
        "public_registration_enabled": public_registration_allowed(config),
        "legal": effective_legal(await get_legal_settings(db)).model_dump(),
    }


async def require_public_registration(request: Request, db: AsyncSession = Depends(get_db)) -> None:
    """Consultado a cada pedido: fechar o cadastro no painel vale na hora."""
    if not public_registration_allowed(await get_system_settings(db)):
        log_audit_event(
            "auth.register",
            outcome="blocked",
            request=request,
            details={"reason": "registration_disabled"},
            level=logging.WARNING,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="O cadastro público está desativado. Solicite acesso ao administrador.",
        )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_public_registration)],
)
async def register(
    payload: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    await enforce_register_rate_limit(request, email=email_norm)

    try:
        terms_version = effective_legal(await get_legal_settings(db)).version
        user = await create_account(
            db, nome=payload.nome, email=email_norm, password=payload.password, terms_version=terms_version
        )
    except EmailAlreadyRegisteredError:
        log_audit_event(
            "auth.register",
            outcome="failure",
            actor_email=email_norm,
            request=request,
            details={"reason": "email_exists"},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=409, detail="E-mail já cadastrado.")

    log_audit_event(
        "auth.register",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        details={"terms_version": terms_version},
    )
    return user


async def _start_session(request: Request, response: Response, user: User, details: dict) -> None:
    await reset_login_limits(request, user.email)
    await remember_login_network(request, user.email)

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
        details=details,
    )


@router.post("/login", response_model=UserResponse | TwoFactorChallenge)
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
        await record_login_failure(email_norm)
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

    config = await get_system_settings(db)
    method = twofa.active_method(config, user)
    if method:
        code_hash = None
        if method != twofa.TOTP:
            await enforce_2fa_send_rate_limit(request, user.id)
            try:
                code_hash = await twofa.deliver_code(config, user)
            except twofa.DeliveryError:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Não foi possível enviar o código de verificação. Fale com o administrador.",
                )
        challenge_token = await twofa.create_challenge(redis_client, user.id, method, code_hash)
        log_audit_event(
            "auth.2fa_challenge",
            actor_id=user.id,
            actor_email=user.email,
            request=request,
            details={"method": method},
        )
        return TwoFactorChallenge(challenge_token=challenge_token, method=method)

    await _start_session(request, response, user, {})
    return user


@router.post("/verify-2fa", response_model=UserResponse, dependencies=[Depends(enforce_origin)])
async def verify_2fa(
    payload: TwoFactorVerify,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    expired = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail="A verificação expirou. Entre novamente."
    )
    token = payload.challenge_token
    entry = await twofa.get_challenge(redis_client, token)
    if not entry:
        raise expired

    attempts = await rate_limiter.hit(
        "2fa_challenge",
        "token",
        twofa.hash_token(token),
        limit=twofa.MAX_ATTEMPTS,
        window_seconds=twofa.CODE_TTL_SECONDS,
    )
    if not attempts.allowed:
        await twofa.close_challenge(redis_client, token)
        raise expired
    await enforce_2fa_verify_rate_limit(request, entry["user_id"])

    stmt = select(User).where(User.id == entry["user_id"], User.is_active.is_(True))
    user = (await db.execute(stmt)).scalar_one_or_none()
    if not user:
        raise expired
    if not await twofa.verify_code(redis_client, user.id, entry, user.twofa_totp_secret_enc, payload.code):
        log_audit_event(
            "auth.2fa_verify",
            outcome="failure",
            actor_id=user.id,
            actor_email=user.email,
            request=request,
            details={"method": entry["method"], "attempt": attempts.count},
            level=logging.WARNING,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido ou já usado. Confira e tente novamente."
        )
    if not await twofa.close_challenge(redis_client, token):
        raise expired

    await _start_session(request, response, user, {"twofa": entry["method"]})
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


@router.post("/forgot-password", dependencies=[Depends(enforce_origin)])
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    await enforce_forgot_password_rate_limit(request, email_norm)

    # Antes de consultar a conta: a resposta é a mesma para qualquer e-mail.
    config = await get_system_settings(db)
    smtp = get_smtp_config(config)
    if not smtp:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=SMTP_UNAVAILABLE_MESSAGE)

    user = (await db.execute(select(User).where(User.email == email_norm))).scalar_one_or_none()
    eligible = user is not None and user.is_active
    log_audit_event(
        "auth.password_reset_requested",
        outcome="success" if eligible else "failure",
        actor_id=user.id if user else None,
        actor_email=email_norm,
        request=request,
        details={} if eligible else {"reason": "inactive_user" if user else "user_not_found"},
    )
    if eligible:
        # Depois da resposta: o tempo de envio não pode revelar que a conta existe.
        base_url = get_public_base_url(request, config.app_public_url)
        background.add_task(send_reset_link, redis_client, smtp, user.id, user.email, base_url)
    return {"message": FORGOT_PASSWORD_MESSAGE}


@router.post("/reset-password", dependencies=[Depends(enforce_origin)])
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    await enforce_reset_password_rate_limit(request)

    user = None
    user_id = await consume_reset_token(redis_client, payload.token)
    if user_id:
        stmt = select(User).where(User.id == user_id, User.is_active.is_(True))
        user = (await db.execute(stmt)).scalar_one_or_none()
    if not user:
        log_audit_event(
            "auth.password_reset_completed",
            outcome="failure",
            actor_id=user_id,
            request=request,
            details={"reason": "user_inactive_or_missing" if user_id else "invalid_or_expired"},
            level=logging.WARNING,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Link de redefinição inválido ou expirado. Solicite um novo.",
        )

    user.password_hash = hash_password(payload.new_password)
    await db.commit()
    revoked = await revoke_other_user_sessions(user.id)
    await reset_login_limits(request, user.email, failures=True)

    log_audit_event(
        "auth.password_reset_completed",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        details={"revoked_sessions": revoked},
    )
    return {"message": "Senha redefinida. Entre com a nova senha."}
