import logging
from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from fastapi.responses import FileResponse

from app.api.deps import enforce_csrf, get_current_user
from app.core.audit import log_audit_event
from app.core.rate_limit import enforce_upload_rate_limit
from app.models.user import User
from app.services.logo_storage import (
    MAX_LOGO_BYTES,
    LogoValidationError,
    delete_user_logo,
    get_user_logo_path,
    save_user_logo,
    validate_upload_metadata,
)

router = APIRouter(prefix="/v1/profile/logo", tags=["logo"])


@router.get("/status")
async def logo_status(user: User = Depends(get_current_user)):
    path = get_user_logo_path(user.id)
    if not path.exists():
        return {"has_logo": False, "size_bytes": None, "updated_at": None}
    st = path.stat()
    return {
        "has_logo": True,
        "size_bytes": st.st_size,
        "updated_at": int(st.st_mtime),
    }


@router.get("")
async def get_logo(user: User = Depends(get_current_user)):
    path = get_user_logo_path(user.id)
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Nenhuma logo cadastrada.")
    return FileResponse(
        path=path,
        media_type="image/png",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("", dependencies=[Depends(enforce_csrf)])
async def upload_logo(
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    await enforce_upload_rate_limit(request, user.id)

    try:
        validate_upload_metadata(file.filename, file.content_type)
        raw = await file.read(MAX_LOGO_BYTES + 1)
        _, saved_bytes = save_user_logo(user.id, raw)
    except LogoValidationError as exc:
        log_audit_event(
            "profile.logo_upload",
            outcome="failure",
            actor_id=user.id,
            actor_email=user.email,
            request=request,
            details={"reason": str(exc)},
            level=logging.WARNING,
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    finally:
        await file.close()

    log_audit_event(
        "profile.logo_upload",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        details={"saved_bytes": saved_bytes},
    )
    return {"status": "ok", "size_bytes": saved_bytes}


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(enforce_csrf)])
async def remove_logo(request: Request, user: User = Depends(get_current_user)):
    removed = delete_user_logo(user.id)
    log_audit_event(
        "profile.logo_delete",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        details={"removed": removed},
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)

