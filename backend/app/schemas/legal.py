"""Termos de uso, política de privacidade e contato do responsável pelo site."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator

from app.core.legal import (
    BODY_MAX,
    CONTACT_EMAIL_MAX,
    CONTACT_URL_MAX,
    DOCUMENT_MAX,
    OPERATOR_NAME_MAX,
    VERSION_MAX,
    check_contact_email,
    check_contact_url,
    clean_legal_text,
)

# Nome usado nas mensagens, limite e se aceita várias linhas
_FIELDS = {
    "operator_name": ("O nome do responsável", OPERATOR_NAME_MAX, False),
    "contact_email": ("O e-mail de contato", CONTACT_EMAIL_MAX, False),
    "contact_url": ("O link de contato", CONTACT_URL_MAX, False),
    "document": ("O documento", DOCUMENT_MAX, False),
    "version": ("A versão dos termos", VERSION_MAX, False),
    "terms_body": ("O texto dos Termos de Uso", BODY_MAX, True),
    "privacy_body": ("O texto da Política de Privacidade", BODY_MAX, True),
}


class LegalSaved(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    operator_name: str | None = None
    contact_email: str | None = None
    contact_url: str | None = None
    document: str | None = None
    version: str | None = None
    terms_body: str | None = None
    privacy_body: str | None = None


class LegalSettingsUpdate(LegalSaved):
    """Substitui todos os campos. Vazio significa "sem personalização"."""

    model_config = ConfigDict(extra="forbid")

    @field_validator("*")
    @classmethod
    def clean(cls, value: str | None, info) -> str | None:
        label, limit, multiline = _FIELDS[info.field_name]
        return clean_legal_text(value or "", label, limit, multiline=multiline) or None

    @field_validator("contact_email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        return value and check_contact_email(value)

    @field_validator("contact_url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        return value and check_contact_url(value)


class LegalMetadata(BaseModel):
    """O que está em vigor. Vazio quando não foi definido em lugar nenhum."""

    operator_name: str
    contact_email: str
    contact_url: str
    document: str
    version: str


class PublicLegal(LegalMetadata):
    # Texto puro, exibido sem interpretar HTML. Nulo: vale o texto padrão das páginas
    terms_body: str | None
    privacy_body: str | None


class LegalPreset(BaseModel):
    operator_name: str
    document: str
    terms_body: str
    privacy_body: str


class LegalSettingsResponse(BaseModel):
    saved: LegalSaved
    # Valores do .env. O link de contato só existe no painel
    defaults: LegalMetadata
    updated_at: datetime | None
    open_source_preset: LegalPreset
