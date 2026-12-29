import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.core.legal import VERSION_MAX


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    nome: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), default="user", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    rt_nome: Mapped[str | None] = mapped_column(String(120), nullable=True)
    rt_registro: Mapped[str | None] = mapped_column(String(60), nullable=True)
    twofa_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)
    twofa_totp_secret_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Aceite dos termos no cadastro público. Nulos nas contas antigas e nas criadas pelo administrador
    terms_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    terms_version: Mapped[str | None] = mapped_column(String(VERSION_MAX), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    projects = relationship("Project", back_populates="owner", cascade="all, delete-orphan")
