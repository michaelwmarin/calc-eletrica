"""Dados legais em vigor: o que o administrador salvou ou, campo a campo, as variáveis LEGAL_*."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.legal_settings import LEGAL_SETTINGS_ID, LegalSettings
from app.schemas.legal import LegalMetadata, PublicLegal


async def get_legal_settings(db: AsyncSession) -> LegalSettings:
    return await db.get(LegalSettings, LEGAL_SETTINGS_ID) or LegalSettings(id=LEGAL_SETTINGS_ID)


def legal_defaults() -> LegalMetadata:
    return LegalMetadata(
        operator_name=settings.LEGAL_OPERATOR_NAME,
        contact_email=settings.LEGAL_CONTACT_EMAIL,
        contact_url="",
        document=settings.LEGAL_DOCUMENT,
        version=settings.LEGAL_VERSION,
    )


def effective_legal(row: LegalSettings) -> LegalMetadata:
    defaults = legal_defaults().model_dump()
    return LegalMetadata(**{name: getattr(row, name) or default for name, default in defaults.items()})


def public_legal(row: LegalSettings) -> PublicLegal:
    return PublicLegal(
        **effective_legal(row).model_dump(), terms_body=row.terms_body or None, privacy_body=row.privacy_body or None
    )
