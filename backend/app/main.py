from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.api.v1 import auth, logo, profile, projects
from app.core.config import settings
from app.core.database import Base, engine
from app.models import project as _project_models  # noqa: F401
from app.models import user as _user_models  # noqa: F401


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.execute(
            text("ALTER TABLE circuits ADD COLUMN IF NOT EXISTS exige_dr BOOLEAN NOT NULL DEFAULT TRUE;")
        )
        await conn.execute(
            text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS distancia_entrada_m DOUBLE PRECISION NOT NULL DEFAULT 0.0;")
        )
        await conn.execute(
            text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS cabo_entrada_mm2 DOUBLE PRECISION NULL;")
        )
        await conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS rt_nome VARCHAR(120) NULL;")
        )
        await conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS rt_registro VARCHAR(60) NULL;")
        )
    yield


app = FastAPI(
    title="CalcEletrica API",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url=None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)

app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(logo.router)
app.include_router(profile.router)


@app.get("/health")
async def health():
    return {"status": "ok", "environment": settings.APP_ENV}