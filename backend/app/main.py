from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy import text
from app.api.v1 import admin, auth, logo, profile, projects, twofa
from app.core.config import settings
from app.core.database import Base, engine
from app.core.origin import is_origin_allowed
from app.models import project as _project_models  # noqa: F401
from app.models import system_settings as _system_settings_models  # noqa: F401
from app.models import user as _user_models  # noqa: F401

logger = logging.getLogger("calceletrica.api")
_CORS_ALLOW_METHODS = "GET, POST, PUT, PATCH, DELETE"
_CORS_ALLOW_HEADERS = "Content-Type, X-CSRF-Token"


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
        await conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS twofa_enabled BOOLEAN NOT NULL DEFAULT FALSE;")
        )
        await conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS twofa_totp_secret_enc TEXT NULL;")
        )
        await conn.execute(text("INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;"))
    if settings.SMTP_HOST and not settings.APP_PUBLIC_URL:
        logger.warning(
            "SMTP ativo sem APP_PUBLIC_URL: links de redefinição usarão o Host da requisição, que pode ser forjado."
        )
    yield


app = FastAPI(
    title="CalcElétrica API",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.DEBUG else None,
    lifespan=lifespan,
)


def _append_vary_origin(response) -> None:
    existing = response.headers.get("Vary")
    if not existing:
        response.headers["Vary"] = "Origin"
    elif "origin" not in {v.strip().lower() for v in existing.split(",")}:
        response.headers["Vary"] = f"{existing}, Origin"


@app.middleware("http")
async def cors_and_security_headers(request: Request, call_next):
    origin = request.headers.get("origin")
    is_preflight = (
        request.method == "OPTIONS"
        and origin is not None
        and "access-control-request-method" in request.headers
    )

    if is_preflight:
        if not is_origin_allowed(request, origin):
            return PlainTextResponse("Disallowed CORS origin", status_code=400)
        response = PlainTextResponse("OK", status_code=200)
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Methods"] = _CORS_ALLOW_METHODS
        response.headers["Access-Control-Allow-Headers"] = _CORS_ALLOW_HEADERS
        response.headers["Access-Control-Max-Age"] = "600"
        _append_vary_origin(response)
    else:
        response = await call_next(request)
        if origin and is_origin_allowed(request, origin):
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Credentials"] = "true"
            _append_vary_origin(response)

    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith(("/v1/auth", "/v1/profile", "/v1/admin")):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Erro interno não tratado em %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Erro interno do servidor."},
    )


app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(logo.router)
app.include_router(profile.router)
app.include_router(twofa.router)
app.include_router(admin.router)


@app.get("/health")
async def health():
    return {"status": "ok"}
