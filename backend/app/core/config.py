import re
from email.utils import parseaddr
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.legal import (
    CONTACT_EMAIL_MAX,
    DEFAULT_LEGAL_VERSION,
    DOCUMENT_MAX,
    OPERATOR_NAME_MAX,
    VERSION_MAX,
    check_contact_email,
    clean_legal_text,
)

_INSECURE_PLACEHOLDERS = ("troque", "substitua", "changeme", "example", "default_secret")

# Endereço local usado quando nada foi configurado: não libera nenhum site externo
DEFAULT_PUBLIC_URL = "https://localhost"

_SENDER_RE = re.compile(r"^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$")


def normalize_public_url(value: str) -> str:
    url = value.strip().rstrip("/")
    if not url:
        return ""
    parsed = urlparse(url)
    if (
        parsed.scheme not in ("http", "https")
        or not parsed.hostname
        or "@" in parsed.netloc
        or parsed.path
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("O endereço público deve ter o formato https://dominio, sem caminho.")
    return url


_BASE_PATH_RE = re.compile(r"(/[A-Za-z0-9][A-Za-z0-9_.-]*)+")


def normalize_base_path(value: str) -> str:
    """Retorna "" para a raiz ou "/prefixo", sem barra final."""
    path = value.strip().strip("/")
    if not path:
        return ""
    path = f"/{path}"
    if not _BASE_PATH_RE.fullmatch(path):
        raise ValueError("BASE_PATH deve ser vazio ou um caminho simples, como /eletrica.")
    return path


def is_email_sender(value: str) -> bool:
    """Aceita nome@dominio ou Nome <nome@dominio>."""
    return bool(_SENDER_RE.match(parseaddr(value)[1]))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_ENV: str = "production"
    DEBUG: bool = False
    # Documentação interativa em /api/docs, sem login. Independente do DEBUG
    ENABLE_API_DOCS: bool = False
    SECRET_KEY: str
    ALLOW_SAME_ORIGIN: bool = True
    CORS_ORIGINS: str = ""
    # Nome antigo de CORS_ORIGINS, usado somente se ela estiver vazia
    ALLOWED_ORIGINS: str = ""
    DATABASE_URL: str
    REDIS_URL: str
    PAYMENT_WEBHOOK_SECRET: str
    # Vale enquanto o administrador não escolher outro valor no painel
    ALLOW_PUBLIC_REGISTRATION: bool = False
    # Responsável pelo site, mostrado no rodapé e nas páginas legais. O painel prevalece, campo a campo.
    LEGAL_OPERATOR_NAME: str = ""
    LEGAL_CONTACT_EMAIL: str = ""
    LEGAL_DOCUMENT: str = ""
    LEGAL_VERSION: str = DEFAULT_LEGAL_VERSION
    RESET_TOKEN_EXPIRE_MINUTES: int = Field(default=30, ge=5, le=60)
    PUBLIC_APP_URL: str = ""
    # Nome antigo de PUBLIC_APP_URL, usado somente se ela estiver vazia
    APP_PUBLIC_URL: str = ""
    BASE_PATH: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_USE_TLS: bool = True

    @field_validator("ALLOW_PUBLIC_REGISTRATION", "ENABLE_API_DOCS", mode="before")
    @classmethod
    def empty_means_off(cls, v: object) -> object:
        """No .env, uma variável sem valor chega como texto vazio."""
        return False if isinstance(v, str) and not v.strip() else v

    @field_validator("LEGAL_OPERATOR_NAME", "LEGAL_CONTACT_EMAIL", "LEGAL_DOCUMENT", "LEGAL_VERSION")
    @classmethod
    def validate_legal(cls, v: str, info) -> str:
        limits = {
            "LEGAL_OPERATOR_NAME": OPERATOR_NAME_MAX,
            "LEGAL_CONTACT_EMAIL": CONTACT_EMAIL_MAX,
            "LEGAL_DOCUMENT": DOCUMENT_MAX,
            "LEGAL_VERSION": VERSION_MAX,
        }
        text = clean_legal_text(v, info.field_name, limits[info.field_name])
        if info.field_name == "LEGAL_CONTACT_EMAIL":
            return check_contact_email(text)
        if info.field_name == "LEGAL_VERSION":
            return text or DEFAULT_LEGAL_VERSION
        return text

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret(cls, v: str) -> str:
        low = v.strip().lower()
        if len(v.strip()) < 32 or any(p in low for p in _INSECURE_PLACEHOLDERS):
            raise ValueError("SECRET_KEY inválida ou insegura (mínimo 32 caracteres sem placeholders).")
        return v

    @field_validator("PAYMENT_WEBHOOK_SECRET")
    @classmethod
    def validate_webhook_secret(cls, v: str) -> str:
        low = v.strip().lower()
        if len(v.strip()) < 16 or any(p in low for p in _INSECURE_PLACEHOLDERS):
            raise ValueError("PAYMENT_WEBHOOK_SECRET inválida ou insegura (mínimo 16 caracteres sem placeholders).")
        return v

    @field_validator("CORS_ORIGINS", "ALLOWED_ORIGINS")
    @classmethod
    def validate_cors_origins(cls, v: str, info) -> str:
        origins = [o.strip() for o in v.split(",") if o.strip()]
        for origin in origins:
            if origin == "*" or "*" in origin:
                raise ValueError(f"{info.field_name} não pode conter wildcard '*' com credenciais.")
            parsed = urlparse(origin)
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                raise ValueError(f"Origem inválida em {info.field_name}: {origin}")
        return ",".join(origins)

    @field_validator("PUBLIC_APP_URL", "APP_PUBLIC_URL")
    @classmethod
    def validate_public_url(cls, v: str) -> str:
        return normalize_public_url(v)

    @field_validator("BASE_PATH")
    @classmethod
    def validate_base_path(cls, v: str) -> str:
        return normalize_base_path(v)

    @field_validator("DEBUG")
    @classmethod
    def block_debug_in_prod(cls, v: bool, info) -> bool:
        if info.data.get("APP_ENV") == "production" and v:
            raise ValueError("DEBUG não pode estar ativo em produção.")
        return v

    @model_validator(mode="after")
    def resolve_and_validate(self) -> "Settings":
        # Precedência: nome novo, nome antigo e, por último, o endereço local
        self.CORS_ORIGINS = self.CORS_ORIGINS or self.ALLOWED_ORIGINS
        self.PUBLIC_APP_URL = self.PUBLIC_APP_URL or self.APP_PUBLIC_URL or DEFAULT_PUBLIC_URL
        # Só com o padrão, sem ALLOW_SAME_ORIGIN, ninguém entraria pelo endereço real: melhor falhar ao iniciar
        if not self.ALLOW_SAME_ORIGIN and not self.CORS_ORIGINS:
            raise ValueError("Configure CORS_ORIGINS ou habilite ALLOW_SAME_ORIGIN.")
        self.CORS_ORIGINS = self.CORS_ORIGINS or DEFAULT_PUBLIC_URL
        if self.SMTP_HOST and not (self.SMTP_FROM or self.SMTP_USER):
            raise ValueError("Com SMTP_HOST definido, informe SMTP_FROM ou SMTP_USER.")
        if self.APP_ENV == "production":
            for origin in self.cors_origins:
                if not origin.startswith("https://"):
                    raise ValueError(
                        f"Em produção, CORS_ORIGINS (ou ALLOWED_ORIGINS) exige HTTPS: {origin}"
                    )
            if any(p in self.DATABASE_URL.lower() for p in _INSECURE_PLACEHOLDERS):
                raise ValueError("DATABASE_URL contém valor de exemplo/placeholder em produção.")
            if not self.PUBLIC_APP_URL.startswith("https://"):
                raise ValueError("Em produção, PUBLIC_APP_URL (ou APP_PUBLIC_URL) exige HTTPS.")
            parsed_redis = urlparse(self.REDIS_URL)
            if not parsed_redis.password:
                raise ValueError("Em produção, REDIS_URL deve incluir autenticação por senha.")
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def configured_public_url(self) -> str:
        """Endereço para links enviados a usuários; vazio no padrão local, que não abre em outro computador."""
        return "" if self.PUBLIC_APP_URL == DEFAULT_PUBLIC_URL else self.PUBLIC_APP_URL


settings = Settings()
