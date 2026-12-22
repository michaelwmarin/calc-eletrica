from __future__ import annotations

import hashlib
import os
import tempfile
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_LOGO_BYTES = 2 * 1024 * 1024  # 2 MiB
MAX_SOURCE_SIDE = 4096
MAX_IMAGE_PIXELS = 4_000_000  # ~4 MP (proteção contra decompression bomb)
OUTPUT_MAX_SIZE = (800, 320)  # Proporção adequada ao cabeçalho A4

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

ALLOWED_LOGO_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_LOGO_MIME_TYPES = {"image/png", "image/jpeg", "image/webp"}

_MAGIC_PNG = b"\x89PNG\r\n\x1a\n"
_MAGIC_JPEG = b"\xff\xd8\xff"


class LogoValidationError(ValueError):
    """Erro de validação de arquivo de logo enviado pelo usuário."""


def validate_upload_metadata(filename: str | None, content_type: str | None) -> None:
    if filename:
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_LOGO_EXTENSIONS:
            raise LogoValidationError("Extensão não suportada. Envie .png, .jpg, .jpeg ou .webp.")
    if content_type:
        mime = content_type.split(";", 1)[0].strip().lower()
        if mime not in ALLOWED_LOGO_MIME_TYPES:
            raise LogoValidationError("Formato não suportado. Envie PNG, JPEG ou WebP.")


def get_logos_dir() -> Path:
    base = Path(os.getenv("LOGOS_DIR", "/app/data/logos")).resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def _detect_magic_format(raw: bytes) -> str | None:
    if len(raw) >= 8 and raw.startswith(_MAGIC_PNG):
        return "PNG"
    if len(raw) >= 3 and raw.startswith(_MAGIC_JPEG):
        return "JPEG"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "WEBP"
    return None


def _logo_filename(user_id: str | int) -> str:
    digest = hashlib.sha256(str(user_id).encode("utf-8")).hexdigest()[:32]
    return f"user_{digest}.png"


def get_user_logo_path(user_id: str | int) -> Path:
    base = get_logos_dir()
    target = (base / _logo_filename(user_id)).resolve()
    if target.parent != base:
        raise LogoValidationError("Caminho de logo inválido.")
    return target


def validate_and_normalize_logo(raw: bytes) -> bytes:
    if not raw:
        raise LogoValidationError("Arquivo vazio.")
    if len(raw) > MAX_LOGO_BYTES:
        raise LogoValidationError("A logo deve ter no máximo 2 MB.")

    detected = _detect_magic_format(raw)
    if detected is None:
        raise LogoValidationError("Formato não suportado. Envie PNG, JPEG ou WebP.")

    try:
        with Image.open(BytesIO(raw)) as img:
            actual_format = (img.format or "").upper()
            if actual_format != detected:
                raise LogoValidationError("O conteúdo do arquivo não corresponde a uma imagem válida.")

            if getattr(img, "n_frames", 1) > 1:
                raise LogoValidationError("Imagens animadas não são permitidas.")

            width, height = img.size
            if width <= 0 or height <= 0:
                raise LogoValidationError("Dimensões de imagem inválidas.")
            if width > MAX_SOURCE_SIDE or height > MAX_SOURCE_SIDE:
                raise LogoValidationError("Dimensões máximas excedidas (4096x4096 px).")
            if width * height > MAX_IMAGE_PIXELS:
                raise LogoValidationError("Resolução máxima excedida (4 megapixels).")

            img.load()
            normalized = ImageOps.exif_transpose(img)
            rgba = normalized.convert("RGBA")
            rgba.thumbnail(OUTPUT_MAX_SIZE, Image.Resampling.LANCZOS)

            # Fundo branco sólido evita artefatos de canal alfa em leitores de PDF
            clean = Image.new("RGB", rgba.size, (255, 255, 255))
            clean.paste(rgba, mask=rgba.getchannel("A"))

            out = BytesIO()
            clean.save(out, format="PNG", optimize=True)
            return out.getvalue()
    except LogoValidationError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise LogoValidationError("Não foi possível processar a imagem enviada.") from exc


def save_user_logo(user_id: str | int, raw: bytes) -> tuple[Path, int]:
    clean_bytes = validate_and_normalize_logo(raw)
    target = get_user_logo_path(user_id)
    base = target.parent

    fd, tmp_name = tempfile.mkstemp(prefix=".tmp_logo_", suffix=".png", dir=base)
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(clean_bytes)
            handle.flush()
        os.chmod(tmp_path, 0o600)
        os.replace(tmp_path, target)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    return target, len(clean_bytes)


def delete_user_logo(user_id: str | int) -> bool:
    target = get_user_logo_path(user_id)
    if target.exists():
        target.unlink()
        return True
    return False
