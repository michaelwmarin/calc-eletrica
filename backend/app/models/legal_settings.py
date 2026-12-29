"""Textos e contato das páginas legais, editados pelo administrador. Uma única linha (id 1).

Campo vazio significa "sem personalização"; veja em `services/legal.py` o que vale no lugar dele.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.legal import CONTACT_EMAIL_MAX, CONTACT_URL_MAX, DOCUMENT_MAX, OPERATOR_NAME_MAX, VERSION_MAX

LEGAL_SETTINGS_ID = 1


class LegalSettings(Base):
    __tablename__ = "legal_settings"
    __table_args__ = (CheckConstraint("id = 1", name="ck_legal_settings_single_row"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False, default=LEGAL_SETTINGS_ID)
    operator_name: Mapped[str | None] = mapped_column(String(OPERATOR_NAME_MAX), nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(CONTACT_EMAIL_MAX), nullable=True)
    contact_url: Mapped[str | None] = mapped_column(String(CONTACT_URL_MAX), nullable=True)
    document: Mapped[str | None] = mapped_column(String(DOCUMENT_MAX), nullable=True)
    version: Mapped[str | None] = mapped_column(String(VERSION_MAX), nullable=True)
    terms_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    privacy_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
