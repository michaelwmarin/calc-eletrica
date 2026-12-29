from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from app.api.docs import add_docs_route, fastapi_options
from app.api.v1 import admin, audit_events, auth, legal, logo, profile, projects, twofa
from app.core.audit import get_audit_logger
from app.core.audit_store import audit_store
from app.core.config import settings
from app.core.database import engine
from app.core.logs import configure_logging
from app.core.migrations import ensure_schema_ready
from app.core.origin import is_origin_allowed
from app.models import audit_event as _audit_event_models  # noqa: F401
from app.models import legal_settings as _legal_settings_models  # noqa: F401
from app.models import project as _project_models  # noqa: F401
from app.models import system_settings as _system_settings_models  # noqa: F401
from app.models import user as _user_models  # noqa: F401

configure_logging()
logger = logging.getLogger("calceletrica.api")
_CORS_ALLOW_METHODS = "GET, POST, PUT, PATCH, DELETE"
_CORS_ALLOW_HEADERS = "Content-Type, X-CSRF-Token"


@asynccontextmanager
async def lifespan(_: FastAPI):
    # O esquema é criado e alterado somente pelo Alembic; aqui ele é apenas conferido
    get_audit_logger()  # um AUDIT_LOG_FILE inválido aparece já no início do log
    async with engine.connect() as conn:
        await conn.run_sync(ensure_schema_ready)
    if settings.SMTP_HOST and not settings.configured_public_url:
        logger.warning(
            "SMTP ativo sem PUBLIC_APP_URL: links de redefinição usarão o Host da requisição, que pode ser forjado."
        )
    audit_store.start()
    try:
        yield
    finally:
        await audit_store.stop()


app = FastAPI(
    title="CalcElétrica API",
    lifespan=lifespan,
    **fastapi_options(settings.ENABLE_API_DOCS),
)
if settings.ENABLE_API_DOCS:
    add_docs_route(app)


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
app.include_router(audit_events.router)
app.include_router(legal.router)


@app.get("/health")
async def health():
    return {"status": "ok"}
