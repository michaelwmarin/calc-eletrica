import logging
import redis.asyncio as redis
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.config import settings
from app.core.database import get_db
from app.core.origin import is_origin_allowed
from app.core.security import verify_csrf
from app.models.user import User
from app.services.system_settings import get_system_settings
from app.services.twofa import active_method

redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)
logger = logging.getLogger("calceletrica.security")


async def register_user_session(user_id: str, session_token: str, ttl_seconds: int) -> None:
    await redis_client.setex(f"session:{session_token}", ttl_seconds, user_id)
    set_key = f"user_sessions:{user_id}"
    await redis_client.sadd(set_key, session_token)
    await redis_client.expire(set_key, ttl_seconds)


async def unregister_user_session(user_id: str | None, session_token: str) -> None:
    await redis_client.delete(f"session:{session_token}")
    if user_id:
        await redis_client.srem(f"user_sessions:{user_id}", session_token)


async def revoke_other_user_sessions(user_id: str, keep_session_token: str | None = None) -> int:
    """Revoga todas as demais sessões ativas do usuário (ex.: após troca de senha)."""
    revoked = 0
    set_key = f"user_sessions:{user_id}"
    try:
        tokens = await redis_client.smembers(set_key)
        for tok in tokens:
            if keep_session_token and tok == keep_session_token:
                continue
            await redis_client.delete(f"session:{tok}")
            await redis_client.srem(set_key, tok)
            revoked += 1
    except Exception as exc:
        logger.warning("Não foi possível revogar sessões paralelas do usuário %s: %s", user_id, exc)
    return revoked


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> User:
    session_token = request.cookies.get("session_id")
    if not session_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Não autenticado.")

    user_id = await redis_client.get(f"session:{session_token}")
    if not user_id:
        log_audit_event(
            "auth.session_invalid",
            outcome="failure",
            request=request,
            details={"reason": "expired_or_unknown"},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessão expirada.")

    result = await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if not user:
        log_audit_event(
            "auth.session_invalid",
            outcome="failure",
            actor_id=user_id,
            request=request,
            details={"reason": "user_inactive_or_missing"},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário inativo ou inexistente.")
    return user


def enforce_origin(request: Request) -> None:
    """Bloqueia requisições vindas de outra origem. Basta para rotas sem sessão, que não têm token CSRF."""
    origin = request.headers.get("origin")
    if origin and not is_origin_allowed(request, origin):
        log_audit_event(
            "auth.csrf_origin_blocked",
            outcome="blocked",
            request=request,
            details={"origin": origin},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Origem não permitida.")


async def enforce_csrf(request: Request):
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        enforce_origin(request)

        cookie_csrf = request.cookies.get("csrf_token")
        header_csrf = request.headers.get("X-CSRF-Token")
        if not verify_csrf(cookie_csrf, header_csrf):
            log_audit_event("auth.csrf_blocked", outcome="blocked", request=request, level=logging.WARNING)
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Sessão inválida. Recarregue a página e tente novamente.")


async def require_admin(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    if user.role != "admin":
        log_audit_event(
            "admin.access_denied",
            outcome="blocked",
            actor_id=user.id,
            actor_email=user.email,
            request=request,
            details={"role": user.role},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito.")

    config = await get_system_settings(db)
    if config.twofa_enabled and config.twofa_enforce_admin and active_method(config, user) is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Ative a verificação em duas etapas em Minha conta para acessar a administração.",
        )
    return user
