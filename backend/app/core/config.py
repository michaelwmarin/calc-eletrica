from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_INSECURE_PLACEHOLDERS = ("troque", "substitua", "changeme", "example", "default_secret")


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
    RESET_TOKEN_EXPIRE_MINUTES: int = Field(default=20, ge=5, le=60)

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
        if self.APP_ENV == "production":
            for origin in self.cors_origins:
                if not origin.startswith("https://"):
                    raise ValueError(
                        f"Em produção, ALLOWED_ORIGINS exige HTTPS: {origin}"
                    )
            if any(p in self.DATABASE_URL.lower() for p in _INSECURE_PLACEHOLDERS):
                raise ValueError("DATABASE_URL contém valor de exemplo/placeholder em produção.")
            parsed_redis = urlparse(self.REDIS_URL)
            if not parsed_redis.password:
                raise ValueError("Em produção, REDIS_URL deve incluir autenticação por senha.")
        return self

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


settings = Settings()
