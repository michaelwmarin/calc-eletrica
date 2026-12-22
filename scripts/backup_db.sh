#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

read_env() {
  local key="$1"
  local fallback="${2:-}"
  if [[ -f ".env" ]]; then
    local val
    val="$(grep -E "^${key}=" .env | tail -n 1 | cut -d'=' -f2- | sed -E "s/^['\"]|['\"]$//g" || true)"
    if [[ -n "$val" ]]; then
      printf '%s' "$val"
      return
    fi
  fi
  printf '%s' "$fallback"
}

POSTGRES_DB="$(read_env POSTGRES_DB calc_eletrica)"
POSTGRES_USER="$(read_env POSTGRES_USER calc_app_user)"
BACKUP_DIR="$(read_env BACKUP_DIR "$PROJECT_DIR/backups")"
RETENTION_DAYS="$(read_env BACKUP_RETENTION_DAYS 14)"
PG_SERVICE="$(read_env PG_SERVICE "")"
LOGOS_VOLUME="$(read_env LOGOS_VOLUME calc-eletrica_logos_data)"
LOGOS_BACKUP_IMAGE="$(read_env LOGOS_BACKUP_IMAGE "")"
if [[ -z "$LOGOS_BACKUP_IMAGE" ]]; then
  # A imagem do backend pode ser local ou do GHCR: usa a do container existente
  BACKEND_ID="$(docker compose ps -aq backend | head -n 1)"
  if [[ -n "$BACKEND_ID" ]]; then
    LOGOS_BACKUP_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$BACKEND_ID")"
  else
    LOGOS_BACKUP_IMAGE="calc-eletrica-backend:latest"
  fi
fi

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]]; then
  echo "Erro: BACKUP_RETENTION_DAYS inválido ('$RETENTION_DAYS')." >&2
  exit 1
fi

if [[ -z "$PG_SERVICE" ]]; then
  SERVICES="$(docker compose config --services)"
  if echo "$SERVICES" | grep -qx "db"; then
    PG_SERVICE="db"
  elif echo "$SERVICES" | grep -qx "postgres"; then
    PG_SERVICE="postgres"
  else
    echo "Erro: defina PG_SERVICE no .env. Serviços encontrados:" >&2
    echo "$SERVICES" >&2
    exit 1
  fi
fi

if ! docker volume inspect "$LOGOS_VOLUME" >/dev/null 2>&1; then
  echo "Erro: volume de logos '$LOGOS_VOLUME' não encontrado." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
FINAL_FILE="${BACKUP_DIR}/calceletrica_${STAMP}.dump"
TMP_FILE="${FINAL_FILE}.tmp"
FINAL_LOGOS_FILE="${BACKUP_DIR}/logos_${STAMP}.tar.gz"
TMP_LOGOS_FILE="${FINAL_LOGOS_FILE}.tmp"
trap 'rm -f "$TMP_FILE" "$TMP_LOGOS_FILE"' EXIT

echo "[$(date -Is)] Gerando backup de '${POSTGRES_DB}' via serviço '${PG_SERVICE}'..."
docker compose exec -T "$PG_SERVICE" pg_dump \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  --format=custom \
  --no-owner \
  --no-acl > "$TMP_FILE"

if [[ ! -s "$TMP_FILE" ]]; then
  echo "Erro: dump vazio." >&2
  exit 1
fi

# Valida integridade lendo o catálogo do arquivo gerado
docker compose exec -T "$PG_SERVICE" pg_restore --list < "$TMP_FILE" > /dev/null

mv "$TMP_FILE" "$FINAL_FILE"
sha256sum "$FINAL_FILE" > "${FINAL_FILE}.sha256"
echo "[$(date -Is)] OK DB: ${FINAL_FILE} ($(du -h "$FINAL_FILE" | cut -f1))"

echo "[$(date -Is)] Gerando backup do volume '${LOGOS_VOLUME}'..."
docker run --rm --network none \
  -v "${LOGOS_VOLUME}:/src:ro" \
  "$LOGOS_BACKUP_IMAGE" \
  tar -czf - -C /src . > "$TMP_LOGOS_FILE"

if [[ ! -s "$TMP_LOGOS_FILE" ]]; then
  echo "Erro: arquivo de logos vazio." >&2
  exit 1
fi

# Valida integridade do tar.gz gerado
tar -tzf "$TMP_LOGOS_FILE" > /dev/null

mv "$TMP_LOGOS_FILE" "$FINAL_LOGOS_FILE"
sha256sum "$FINAL_LOGOS_FILE" > "${FINAL_LOGOS_FILE}.sha256"
echo "[$(date -Is)] OK LOGOS: ${FINAL_LOGOS_FILE} ($(du -h "$FINAL_LOGOS_FILE" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name 'calceletrica_*.dump' -o -name 'calceletrica_*.dump.sha256' \
     -o -name 'logos_*.tar.gz' -o -name 'logos_*.tar.gz.sha256' \) \
  -mtime +"$RETENTION_DAYS" -print -delete
