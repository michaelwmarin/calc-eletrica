import re
from email.utils import parseaddr
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_INSECURE_PLACEHOLDERS = ("troque", "substitua", "changeme", "example", "default_secret")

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
    SECRET_KEY: str
    ALLOW_SAME_ORIGIN: bool = True
    ALLOWED_ORIGINS: str = ""
    DATABASE_URL: str
    REDIS_URL: str
    PAYMENT_WEBHOOK_SECRET: str
    RESET_TOKEN_EXPIRE_MINUTES: int = Field(default=30, ge=5, le=60)
    APP_PUBLIC_URL: str = ""
    BASE_PATH: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_USE_TLS: bool = True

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

    @field_validator("ALLOWED_ORIGINS")
    @classmethod
    def validate_allowed_origins(cls, v: str) -> str:
        origins = [o.strip() for o in v.split(",") if o.strip()]
        for origin in origins:
            if origin == "*" or "*" in origin:
                raise ValueError("ALLOWED_ORIGINS não pode conter wildcard '*' com credenciais.")
            parsed = urlparse(origin)
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                raise ValueError(f"Origem inválida em ALLOWED_ORIGINS: {origin}")
        return v

    @field_validator("APP_PUBLIC_URL")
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
    def validate_production_constraints(self) -> "Settings":
        if not self.ALLOW_SAME_ORIGIN and not self.cors_origins:
            raise ValueError("Configure ALLOWED_ORIGINS ou habilite ALLOW_SAME_ORIGIN.")
        if self.SMTP_HOST and not (self.SMTP_FROM or self.SMTP_USER):
            raise ValueError("Com SMTP_HOST definido, informe SMTP_FROM ou SMTP_USER.")
        if self.APP_ENV == "production":
            for origin in self.cors_origins:
                if not origin.startswith("https://"):
                    raise ValueError(
                        f"Em produção, ALLOWED_ORIGINS exige HTTPS: {origin}"
                    )
            if any(p in self.DATABASE_URL.lower() for p in _INSECURE_PLACEHOLDERS):
                raise ValueError("DATABASE_URL contém valor de exemplo/placeholder em produção.")
            if self.APP_PUBLIC_URL and not self.APP_PUBLIC_URL.startswith("https://"):
                raise ValueError("Em produção, APP_PUBLIC_URL exige HTTPS.")
            parsed_redis = urlparse(self.REDIS_URL)
            if not parsed_redis.password:
                raise ValueError("Em produção, REDIS_URL deve incluir autenticação por senha.")
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


settings = Settings()
