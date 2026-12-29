from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, String, Text, false, true
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

SETTINGS_ID = 1


class SystemSettings(Base):
    """Linha única (id=1). As colunas *_enc guardam segredos criptografados."""

    __tablename__ = "system_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    smtp_host: Mapped[str] = mapped_column(String(255), nullable=False, server_default="")
    smtp_port: Mapped[int] = mapped_column(Integer, nullable=False, server_default="587")
    smtp_user: Mapped[str] = mapped_column(String(255), nullable=False, server_default="")
    smtp_password_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    smtp_from: Mapped[str] = mapped_column(String(255), nullable=False, server_default="")
    smtp_use_tls: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=true())
    app_public_url: Mapped[str] = mapped_column(String(255), nullable=False, server_default="")
    twofa_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    twofa_provider: Mapped[str] = mapped_column(String(20), nullable=False, server_default="totp")
    twofa_api_url: Mapped[str] = mapped_column(String(500), nullable=False, server_default="")
    twofa_api_token_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    twofa_enforce_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    # Nulo: vale o ALLOW_PUBLIC_REGISTRATION do .env
    public_registration_enabled: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, onupdate=lambda: datetime.now(timezone.utc)
    )


def default_settings() -> SystemSettings:
    """Valores iniciais, iguais aos padrões das colunas."""
    return SystemSettings(
        id=SETTINGS_ID,
        smtp_host="",
        smtp_port=587,
        smtp_user="",
        smtp_from="",
        smtp_use_tls=True,
        app_public_url="",
        twofa_enabled=False,
        twofa_provider="totp",
        twofa_api_url="",
        twofa_enforce_admin=False,
    )
