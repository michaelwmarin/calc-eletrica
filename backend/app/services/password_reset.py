import logging
from typing import Any

from app.core.config import settings
from app.core.security import generate_reset_token, hash_reset_token
from app.services.mailer import send_email
from app.services.system_settings import SmtpConfig

logger = logging.getLogger("calceletrica.security")


def _token_key(token_hash: str) -> str:
    return f"pwd_reset:{token_hash}"


def _user_key(user_id: str) -> str:
    return f"pwd_reset_user:{user_id}"


async def create_reset_token(redis: Any, user_id: str) -> str:
    """Gera um token de uso único. O Redis guarda só o hash, e o token anterior do usuário deixa de valer."""
    raw_token, token_hash, _ = generate_reset_token()
    ttl_seconds = settings.RESET_TOKEN_EXPIRE_MINUTES * 60
    previous = await redis.get(_user_key(user_id))
    if previous:
        await redis.delete(_token_key(previous))
    await redis.setex(_token_key(token_hash), ttl_seconds, user_id)
    await redis.setex(_user_key(user_id), ttl_seconds, token_hash)
    return raw_token


async def consume_reset_token(redis: Any, raw_token: str) -> str | None:
    """Lê e apaga o token em uma única operação, para que duas requisições não usem o mesmo link."""
    return await redis.getdel(_token_key(hash_reset_token(raw_token)))


async def revoke_reset_token(redis: Any, user_id: str) -> None:
    token_hash = await redis.getdel(_user_key(user_id))
    if token_hash:
        await redis.delete(_token_key(token_hash))


def build_reset_link(base_url: str, raw_token: str) -> str:
    return f"{base_url.rstrip('/')}{settings.BASE_PATH}/redefinir-senha?token={raw_token}"


async def send_reset_link(redis: Any, smtp: SmtpConfig, user_id: str, email: str, base_url: str | None) -> None:
    """Roda em segundo plano: falhas vão para o log, sem token nem e-mail."""
    try:
        if not base_url:
            logger.error("Link não enviado: defina APP_PUBLIC_URL.")
            return
        raw_token = await create_reset_token(redis, user_id)
        await send_email(
            smtp,
            email,
            "Redefinição de senha do CalcElétrica",
            "Recebemos um pedido para redefinir a senha da sua conta no CalcElétrica.\n\n"
            f"Para criar uma nova senha, abra o link abaixo em até {settings.RESET_TOKEN_EXPIRE_MINUTES} minutos:\n\n"
            f"{build_reset_link(base_url, raw_token)}\n\n"
            "O link funciona uma única vez. Se você não fez este pedido, ignore este e-mail: sua senha continua a mesma.\n",
        )
    except Exception as exc:
        logger.error("Falha ao enviar link de redefinição do usuário %s: %s", user_id, type(exc).__name__)
