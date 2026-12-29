import re
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

from app.core.config import is_email_sender, normalize_public_url, settings

_HOST_RE = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$|^[0-9A-Fa-f:]+$")


class SystemSettingsUpdate(BaseModel):
    """Campos omitidos ficam como estão. Segredo vazio mantém o valor salvo."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    smtp_host: str = Field(default="", max_length=255)
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_user: str = Field(default="", max_length=255)
    smtp_password: str = Field(default="", max_length=500)
    smtp_from: str = Field(default="", max_length=255)
    smtp_use_tls: bool = True
    app_public_url: str = Field(default="", max_length=255)
    twofa_enabled: bool = False
    twofa_provider: Literal["totp", "email", "webhook_api"] = "totp"
    twofa_api_url: str = Field(default="", max_length=500)
    twofa_api_token: str = Field(default="", max_length=2000)
    twofa_enforce_admin: bool = False
    # Nulo volta ao valor do .env
    public_registration_enabled: StrictBool | None = None

    @field_validator("smtp_user", "smtp_password", "smtp_from", "twofa_api_token", "twofa_api_url")
    @classmethod
    def reject_control_chars(cls, v: str) -> str:
        if any(ord(ch) < 32 or ord(ch) == 127 for ch in v):
            raise ValueError("O campo contém caracteres de controle inválidos.")
        return v

    @field_validator("smtp_host")
    @classmethod
    def validate_host(cls, v: str) -> str:
        if v and not _HOST_RE.match(v):
            raise ValueError("Host SMTP inválido. Informe só o nome ou IP do servidor, sem http:// nem porta.")
        return v

    @field_validator("smtp_from")
    @classmethod
    def validate_from(cls, v: str) -> str:
        if v and not is_email_sender(v):
            raise ValueError("Remetente inválido. Use nome@dominio ou Nome <nome@dominio>.")
        return v

    @field_validator("app_public_url")
    @classmethod
    def validate_public_url(cls, v: str) -> str:
        url = normalize_public_url(v)
        if url and settings.APP_ENV == "production" and not url.startswith("https://"):
            raise ValueError("O endereço público deve usar HTTPS.")
        return url

    @field_validator("twofa_api_url")
    @classmethod
    def validate_api_url(cls, v: str) -> str:
        if not v:
            return v
        parsed = urlparse(v)
        if parsed.scheme != "https" or not parsed.hostname or "@" in parsed.netloc:
            raise ValueError("A URL da API externa deve usar HTTPS e não pode conter usuário ou senha.")
        return v


class SystemSettingsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_from: str
    smtp_use_tls: bool
    app_public_url: str
    twofa_enabled: bool
    twofa_provider: str
    twofa_api_url: str
    twofa_enforce_admin: bool
    public_registration_enabled: bool | None
    # Valor em vigor e valor do .env
    public_registration_effective: bool = False
    public_registration_default: bool = False
    has_smtp_password: bool = False
    has_twofa_api_token: bool = False
    # Origem do SMTP em uso: "database", "env" ou nenhuma
    smtp_source: str | None = None
