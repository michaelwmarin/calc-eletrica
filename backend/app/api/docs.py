"""Documentação interativa da API, publicada somente com ENABLE_API_DOCS=true."""

from fastapi import FastAPI
from fastapi.openapi.docs import get_swagger_ui_html

from app.core.config import settings

# O Swagger UI vem de um CDN. O Nginx troca a política do site por esta só em /api/docs.
DOCS_CSP = (
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'self'; "
    "img-src 'self' data:; style-src 'unsafe-inline' https://cdn.jsdelivr.net; "
    "script-src 'unsafe-inline' https://cdn.jsdelivr.net"
)


def fastapi_options(enabled: bool) -> dict:
    """O Nginx publica a API em /api, depois do BASE_PATH: os endereços da documentação precisam do prefixo."""
    return {
        "docs_url": None,
        "redoc_url": None,
        "openapi_url": "/openapi.json" if enabled else None,
        "servers": [{"url": f"{settings.BASE_PATH}/api"}],
        "root_path_in_servers": False,
    }


def add_docs_route(app: FastAPI) -> None:
    @app.get("/docs", include_in_schema=False)
    async def api_docs():
        response = get_swagger_ui_html(
            # Relativo a /docs: funciona com qualquer prefixo
            openapi_url="openapi.json",
            title=app.title,
            swagger_favicon_url="data:,",
        )
        response.headers["Content-Security-Policy"] = DOCS_CSP
        return response
