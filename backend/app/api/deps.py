import redis.asyncio as redis
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.core.database import get_db
import logging
from app.core.audit import log_audit_event
from app.core.security import verify_csrf
from app.models.user import User

redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> User:
    session_token = request.cookies.get("session_id")
    if not session_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Não autenticado.")

    user_id = await redis_client.get(f"session:{session_token}")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessão expirada.")

    result = await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário inválido.")
    return user


async def enforce_csrf(request: Request):
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        cookie_csrf = request.cookies.get("csrf_token")
        header_csrf = request.headers.get("X-CSRF-Token")
        if not verify_csrf(cookie_csrf, header_csrf):
            log_audit_event("auth.csrf_blocked", outcome="blocked", request=request, level=logging.WARNING)
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF token inválido.")


async def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito.")
    return user