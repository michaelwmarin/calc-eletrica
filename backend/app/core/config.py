from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_ENV: str = "production"
    DEBUG: bool = False
    SECRET_KEY: str
    ALLOWED_ORIGINS: str
    DATABASE_URL: str
    REDIS_URL: str
    PAYMENT_WEBHOOK_SECRET: str
    RESET_TOKEN_EXPIRE_MINUTES: int = 20

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret(cls, v: str) -> str:
        if len(v) < 32 or "troque" in v.lower():
            raise ValueError("SECRET_KEY inválida ou insegura.")
        return v

    @field_validator("DEBUG")
    @classmethod
    def block_debug_in_prod(cls, v: bool, info) -> bool:
        if info.data.get("APP_ENV") == "production" and v:
            raise ValueError("DEBUG não pode estar ativo em produção.")
        return v

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


settings = Settings()