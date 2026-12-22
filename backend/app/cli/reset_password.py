"""Redefinição de senha pelo administrador. Use scripts/reset_password.sh."""

import argparse
import asyncio
import logging
import sys

from pydantic import ValidationError
from sqlalchemy import select

from app.api.deps import redis_client, revoke_other_user_sessions
from app.core.audit import get_audit_logger, log_audit_event
from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.security import hash_password
from app.models import project as _project_models  # noqa: F401
from app.models.user import User
from app.schemas.auth import ResetPasswordRequest
from app.services.system_settings import get_system_settings
from app.services.password_reset import build_reset_link, create_reset_token, revoke_reset_token


def _audit_to_container_log() -> None:
    """Envia a auditoria ao log do container, e não ao terminal de quem executa o comando."""
    try:
        stream = open("/proc/1/fd/2", "w", encoding="utf-8")
    except OSError:
        return
    for handler in get_audit_logger().handlers:
        if type(handler) is logging.StreamHandler:
            handler.setStream(stream)


async def run(email: str, base_url: str, set_password: bool, disable_2fa: bool) -> int:
    new_password = None
    if set_password:
        try:
            new_password = ResetPasswordRequest(token="cli", new_password=sys.stdin.readline().rstrip("\r\n")).new_password
        except ValidationError:
            print("Erro: a senha deve ter de 8 a 128 caracteres e não pode conter apenas espaços.", file=sys.stderr)
            return 1

    try:
        async with AsyncSessionLocal() as db:
            user = (await db.execute(select(User).where(User.email == email.strip().lower()))).scalar_one_or_none()
            if not user or not user.is_active:
                print("Erro: conta inexistente ou inativa.", file=sys.stderr)
                return 1

            if disable_2fa:
                user.twofa_enabled = False
                user.twofa_totp_secret_enc = None
                config = await get_system_settings(db)
                lifted = user.role == "admin" and config.twofa_enforce_admin
                if lifted:
                    config.twofa_enforce_admin = False
                await db.commit()
                log_audit_event(
                    "auth.2fa_disabled",
                    actor_id=user.id,
                    actor_email=user.email,
                    details={"source": "cli", "enforce_admin_lifted": lifted},
                )
                print("Verificação em duas etapas desativada para essa conta.")
                if lifted:
                    print("A exigência de 2FA para administradores também foi desligada. Reative-a no painel.")
                return 0

            if new_password is None:
                base_url = base_url or (await get_system_settings(db)).app_public_url or settings.APP_PUBLIC_URL
                if not base_url:
                    print("Erro: informe o endereço do sistema ou defina o endereço público no painel.", file=sys.stderr)
                    return 1
                link = build_reset_link(base_url, await create_reset_token(redis_client, user.id))
                log_audit_event(
                    "auth.password_reset_requested", actor_id=user.id, actor_email=user.email, details={"source": "cli"}
                )
                print(f"Link válido por {settings.RESET_TOKEN_EXPIRE_MINUTES} minutos, para um único uso:\n{link}")
                return 0

            user.password_hash = hash_password(new_password)
            await db.commit()
            await revoke_reset_token(redis_client, user.id)
            revoked = await revoke_other_user_sessions(user.id)
            log_audit_event(
                "auth.password_reset_completed",
                actor_id=user.id,
                actor_email=user.email,
                details={"source": "cli", "revoked_sessions": revoked},
            )
            print("Senha redefinida. As sessões abertas dessa conta foram encerradas.")
            return 0
    finally:
        await redis_client.aclose()
        await engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("email")
    parser.add_argument("--url", default="")
    parser.add_argument("--set-password", action="store_true", help="lê a nova senha da entrada padrão")
    parser.add_argument("--disable-2fa", action="store_true")
    args = parser.parse_args()
    _audit_to_container_log()
    return asyncio.run(run(args.email, args.url, args.set_password, args.disable_2fa))


if __name__ == "__main__":
    sys.exit(main())
