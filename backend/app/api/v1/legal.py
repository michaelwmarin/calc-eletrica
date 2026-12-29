"""Dados legais públicos, lidos sem sessão por /termos e /privacidade."""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.legal import PublicLegal
from app.services.legal import get_legal_settings, public_legal

router = APIRouter(prefix="/v1/legal", tags=["legal"])


@router.get("", response_model=PublicLegal)
async def read_legal(db: AsyncSession = Depends(get_db)):
    return public_legal(await get_legal_settings(db))
