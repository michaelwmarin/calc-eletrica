import logging
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import enforce_csrf, redis_client, require_admin, revoke_other_user_sessions
from app.core.audit import log_audit_event
from app.core.config import settings
from app.core.crypto import encrypt_secret
from app.core.database import get_db
from app.core.origin import get_public_base_url
from app.core.rate_limit import enforce_smtp_test_rate_limit
from app.core.security import hash_password
from app.models.project import Project
from app.models.legal_settings import LegalSettings
from app.models.system_settings import SystemSettings
from app.models.user import User
from app.schemas.auth import check_new_password, clean_text
from app.schemas.legal import LegalSaved, LegalSettingsResponse, LegalSettingsUpdate
from app.schemas.system_settings import SystemSettingsResponse, SystemSettingsUpdate
from app.services.accounts import EmailAlreadyRegisteredError, create_account
from app.services.legal import effective_legal, get_legal_settings, legal_defaults
from app.services.legal_preset import OPEN_SOURCE_PRESET
from app.services.logo_storage import delete_user_logo
from app.services.mailer import describe_smtp_error, send_email
from app.services.password_reset import build_reset_link, create_reset_token, revoke_reset_token
from app.services.system_settings import (
    get_smtp_config,
    get_system_settings,
    public_registration_allowed,
    smtp_source,
)
from app.services.twofa import clear_setup

logger = logging.getLogger("calceletrica.api")
router = APIRouter(
    prefix="/v1/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)


class AdminUserSummary(BaseModel):
    id: str
    name: str
    email: str
    role: str
    is_active: bool
    twofa_enabled: bool
    projects_count: int
    created_at: datetime


class AdminUserStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: bool


class UserSearch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    q: str = Field(default="", max_length=120)
    limit: int = Field(default=50, ge=1, le=100)
    offset: int = Field(default=0, ge=0)


class AdminUserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["user", "admin"] = "user"

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return clean_text(value, 2, 120, "Nome")

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return check_new_password(value, "A senha")


class AdminSetPassword(BaseModel):
    model_config = ConfigDict(extra="forbid")

    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return check_new_password(value, "A nova senha")


@router.get("/stats")
async def admin_stats(
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    active_users = (
        await db.execute(select(func.count(User.id)).where(User.is_active.is_(True)))
    ).scalar_one()
    total_projects = (await db.execute(select(func.count(Project.id)))).scalar_one()

    log_audit_event(
        "admin.stats_view",
        outcome="success",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
    )
    return {
        "total_users": total_users,
        "active_users": active_users,
        "total_projects": total_projects,
    }


def _user_summary(user: User, projects_count: int) -> AdminUserSummary:
    return AdminUserSummary(
        id=user.id,
        name=user.nome,
        email=user.email,
        role=user.role,
        is_active=user.is_active,
        twofa_enabled=user.twofa_enabled,
        projects_count=projects_count,
        created_at=user.created_at,
    )


@router.get("/users", response_model=list[AdminUserSummary])
async def list_users(
    request: Request,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    return await _list_users(UserSearch(limit=limit, offset=offset), request, admin, db)


@router.post("/users/search", response_model=list[AdminUserSummary], dependencies=[Depends(enforce_csrf)])
async def search_users(
    payload: UserSearch,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """O termo vai no corpo: na URL, um e-mail ficaria nos logs de acesso e de erro de cada proxy."""
    return await _list_users(payload, request, admin, db)


async def _list_users(search: UserSearch, request: Request, admin: User, db: AsyncSession) -> list[AdminUserSummary]:
    limit, offset, term = search.limit, search.offset, search.q.strip()
    projects_count = (
        select(func.count(Project.id)).where(Project.user_id == User.id).correlate(User).scalar_subquery()
    )
    stmt = select(User, projects_count).order_by(User.created_at.desc(), User.id).offset(offset).limit(limit)
    if term:
        stmt = stmt.where(
            or_(User.nome.icontains(term, autoescape=True), User.email.icontains(term, autoescape=True))
        )
    rows = (await db.execute(stmt)).all()

    log_audit_event(
        "admin.users_list",
        outcome="success",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        details={"limit": limit, "offset": offset, "filtered": bool(term), "returned": len(rows)},
    )
    return [_user_summary(user, count) for user, count in rows]


async def _get_target(db: AsyncSession, user_id: str) -> User:
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")
    return target


def _block_own_account(admin: User, user_id: str) -> None:
    """Em Minha conta essas trocas pedem a senha atual. Aqui, uma sessão roubada a contornaria."""
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Use Minha conta para alterar sua própria conta."
        )


def _audit_user_change(event: str, request: Request, admin: User, target: User, details: dict | None = None) -> None:
    log_audit_event(
        event,
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        resource_type="user",
        resource_id=target.id,
        resource_label=target.email,
        details=details,
        level=logging.WARNING,
    )


@router.post(
    "/users",
    response_model=AdminUserSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_csrf)],
)
async def create_user(
    payload: AdminUserCreate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Funciona também com o cadastro público desativado."""
    try:
        user = await create_account(
            db, nome=payload.name, email=payload.email, password=payload.password, role=payload.role
        )
    except EmailAlreadyRegisteredError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Já existe uma conta com este e-mail.") from None
    _audit_user_change("admin.user_created", request, admin, user, {"role": user.role})
    return _user_summary(user, 0)


@router.post("/users/{user_id}/reset-password-link", dependencies=[Depends(enforce_csrf)])
async def generate_reset_link(
    user_id: str,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    _block_own_account(admin, user_id)
    target = await _get_target(db, user_id)
    if not target.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Ative a conta antes de gerar o link de redefinição."
        )
    base_url = get_public_base_url(request, (await get_system_settings(db)).app_public_url)
    if not base_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Preencha o endereço público do sistema na aba E-mail (SMTP)."
        )
    raw_token = await create_reset_token(redis_client, target.id)
    _audit_user_change("admin.user_reset_link_generated", request, admin, target)
    return {
        "reset_link": build_reset_link(base_url, raw_token),
        "expires_in_minutes": settings.RESET_TOKEN_EXPIRE_MINUTES,
    }


@router.post("/users/{user_id}/set-password", dependencies=[Depends(enforce_csrf)])
async def set_user_password(
    user_id: str,
    payload: AdminSetPassword,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    _block_own_account(admin, user_id)
    target = await _get_target(db, user_id)
    target.password_hash = hash_password(payload.new_password)
    await db.commit()
    await revoke_reset_token(redis_client, target.id)
    revoked = await revoke_other_user_sessions(target.id)
    _audit_user_change("admin.user_password_changed", request, admin, target, {"revoked_sessions": revoked})
    return {"status": "ok", "revoked_sessions": revoked}


@router.patch("/users/{user_id}/status", dependencies=[Depends(enforce_csrf)])
async def set_user_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é permitido desativar a própria conta administradora.",
        )
    target = await _get_target(db, user_id)
    target.is_active = payload.is_active
    await db.commit()
    revoked = 0 if payload.is_active else await revoke_other_user_sessions(target.id)
    _audit_user_change(
        "admin.user_status_changed",
        request,
        admin,
        target,
        {"is_active": payload.is_active, "revoked_sessions": revoked},
    )
    return {"id": target.id, "is_active": payload.is_active}


@router.post("/users/{user_id}/reset-2fa", dependencies=[Depends(enforce_csrf)])
async def reset_user_2fa(
    user_id: str,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    _block_own_account(admin, user_id)
    target = await _get_target(db, user_id)
    target.twofa_enabled = False
    target.twofa_totp_secret_enc = None
    await db.commit()
    await clear_setup(redis_client, target.id)
    _audit_user_change("admin.user_2fa_reset", request, admin, target)
    return {"id": target.id, "twofa_enabled": False}


@router.delete(
    "/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(enforce_csrf)]
)
async def delete_user(
    user_id: str,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Exclusão definitiva: obras e circuitos são removidos junto com a conta."""
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é permitido excluir a própria conta administradora.",
        )
    target = await _get_target(db, user_id)
    projects = (await db.execute(select(func.count(Project.id)).where(Project.user_id == target.id))).scalar_one()
    await db.delete(target)
    await db.commit()

    # A conta já não existe: uma falha na limpeza não pode ser informada como falha na exclusão.
    revoked = await revoke_other_user_sessions(target.id)
    try:
        await revoke_reset_token(redis_client, target.id)
        await clear_setup(redis_client, target.id)
        delete_user_logo(target.id)
    except Exception as exc:
        logger.error("Limpeza incompleta após excluir o usuário %s: %s", target.id, type(exc).__name__)
    log_audit_event(
        "admin.user_deleted",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        resource_type="user",
        resource_id=target.id,
        resource_label=target.email,
        details={"deleted_projects": projects, "revoked_sessions": revoked},
        level=logging.WARNING,
    )


def _settings_response(row: SystemSettings) -> SystemSettingsResponse:
    result = SystemSettingsResponse.model_validate(row)
    result.has_smtp_password = bool(row.smtp_password_enc)
    result.has_twofa_api_token = bool(row.twofa_api_token_enc)
    result.smtp_source = smtp_source(row)
    result.public_registration_effective = public_registration_allowed(row)
    result.public_registration_default = settings.ALLOW_PUBLIC_REGISTRATION
    return result


def _check_consistency(row: SystemSettings) -> None:
    error = None
    if row.smtp_host and not row.smtp_from:
        error = "Informe o remetente do servidor SMTP."
    elif row.twofa_enabled and row.twofa_provider == "email" and not smtp_source(row):
        error = "Configure o SMTP antes de usar a verificação por e-mail."
    elif row.twofa_enabled and row.twofa_provider == "webhook_api" and not (row.twofa_api_url and row.twofa_api_token_enc):
        error = "Informe a URL e o token da API externa."
    if error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error)


def _legal_response(row: LegalSettings) -> LegalSettingsResponse:
    return LegalSettingsResponse(
        saved=LegalSaved.model_validate(row),
        defaults=legal_defaults(),
        updated_at=row.updated_at,
        open_source_preset=OPEN_SOURCE_PRESET,
    )


@router.get("/settings/legal", response_model=LegalSettingsResponse)
async def read_legal_settings(db: AsyncSession = Depends(get_db)):
    return _legal_response(await get_legal_settings(db))


@router.put("/settings/legal", response_model=LegalSettingsResponse, dependencies=[Depends(enforce_csrf)])
async def update_legal_settings(
    payload: LegalSettingsUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    row = await get_legal_settings(db)
    changed = [name for name, value in payload.model_dump().items() if getattr(row, name) != value]
    if changed:
        for name in changed:
            setattr(row, name, getattr(payload, name))
        row.updated_at = datetime.now(timezone.utc)
        row.updated_by_user_id = admin.id
        db.add(row)
        await db.commit()
        log_audit_event(
            "admin.legal_updated",
            actor_id=admin.id,
            actor_email=admin.email,
            request=request,
            # Só os nomes dos campos: os textos e o contato não vão para a auditoria
            details={"changed_fields": sorted(changed), "terms_version": effective_legal(row).version},
            level=logging.WARNING,
        )
    return _legal_response(row)


@router.get("/settings", response_model=SystemSettingsResponse)
async def read_settings(db: AsyncSession = Depends(get_db)):
    return _settings_response(await get_system_settings(db))


@router.put("/settings", response_model=SystemSettingsResponse, dependencies=[Depends(enforce_csrf)])
async def update_settings(
    payload: SystemSettingsUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    row = await get_system_settings(db)
    values = payload.model_dump(exclude_unset=True)
    changed = []
    for name in ("smtp_password", "twofa_api_token"):
        secret = values.pop(name, "")
        if secret:
            setattr(row, f"{name}_enc", encrypt_secret(secret))
            changed.append(name)
    for name, value in values.items():
        if getattr(row, name) != value:
            setattr(row, name, value)
            changed.append(name)
    # Um segredo sem o usuário ou a URL a que pertence não tem uso.
    if not row.smtp_host or not row.smtp_user:
        row.smtp_password_enc = None
    if not row.twofa_api_url:
        row.twofa_api_token_enc = None
    _check_consistency(row)

    db.add(row)
    await db.commit()
    log_audit_event(
        "admin.settings_updated",
        actor_id=admin.id,
        actor_email=admin.email,
        request=request,
        details={
            "changed_fields": sorted(changed),
            "twofa_enabled": row.twofa_enabled,
            "twofa_provider": row.twofa_provider,
            "public_registration": public_registration_allowed(row),
        },
        level=logging.WARNING,
    )
    return _settings_response(row)


@router.post("/settings/test-smtp", dependencies=[Depends(enforce_csrf)])
async def test_smtp(
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await enforce_smtp_test_rate_limit(request, admin.id)
    smtp = get_smtp_config(await get_system_settings(db))
    if not smtp:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Salve o host e o remetente antes de testar.")
    try:
        await send_email(
            smtp,
            admin.email,
            "Teste de e-mail do CalcElétrica",
            "O envio de e-mails do CalcElétrica está funcionando.\n",
        )
    except Exception as exc:
        log_audit_event(
            "admin.smtp_test",
            outcome="failure",
            actor_id=admin.id,
            actor_email=admin.email,
            request=request,
            details={"error": type(exc).__name__},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=describe_smtp_error(exc))
    log_audit_event("admin.smtp_test", actor_id=admin.id, actor_email=admin.email, request=request)
    return {"message": f"E-mail de teste enviado para {admin.email}."}
