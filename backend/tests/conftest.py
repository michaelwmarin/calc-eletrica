import os
import secrets

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("SECRET_KEY", secrets.token_hex(32))
os.environ.setdefault("ALLOWED_ORIGINS", "https://localhost")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://test:test@localhost:5432/test_db")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("PAYMENT_WEBHOOK_SECRET", secrets.token_hex(32))

