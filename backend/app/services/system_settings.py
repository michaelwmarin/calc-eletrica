from dataclasses import dataclass, field

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import is_email_sender, settings
from app.core.crypto import decrypt_secret
from app.models.system_settings import SETTINGS_ID, SystemSettings, default_settings


@dataclass(frozen=True)
class SmtpConfig:
    host: str
    port: int
    user: str
    password: str = field(repr=False)
    sender: str
    use_tls: bool


async def get_system_settings(db: AsyncSession) -> SystemSettings:
    return await db.get(SystemSettings, SETTINGS_ID) or default_settings()


def public_registration_allowed(row: SystemSettings) -> bool:
    """A escolha do painel ou, se não houver nenhuma, o .env."""
    if row.public_registration_enabled is None:
        return settings.ALLOW_PUBLIC_REGISTRATION
    return row.public_registration_enabled


def smtp_source(row: SystemSettings) -> str | None:
    """O bloco de SMTP vem inteiro do banco ou inteiro do .env, para não misturar credenciais de servidores."""
    if row.smtp_host:
        return "database" if is_email_sender(row.smtp_from) else None
    if settings.SMTP_HOST and is_email_sender(settings.SMTP_FROM or settings.SMTP_USER):
        return "env"
    return None


def get_smtp_config(row: SystemSettings) -> SmtpConfig | None:
    source = smtp_source(row)
    if source == "database":
        return SmtpConfig(
            host=row.smtp_host,
            port=row.smtp_port,
            user=row.smtp_user,
            password=decrypt_secret(row.smtp_password_enc) or "",
            sender=row.smtp_from,
            use_tls=row.smtp_use_tls,
        )
    if source == "env":
        return SmtpConfig(
            host=settings.SMTP_HOST,
            port=settings.SMTP_PORT,
            user=settings.SMTP_USER,
            password=settings.SMTP_PASSWORD,
            sender=settings.SMTP_FROM or settings.SMTP_USER,
            use_tls=settings.SMTP_USE_TLS,
        )
    return None
