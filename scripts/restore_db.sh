#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

DUMP_FILE="${1:-}"
AUTO_YES="${2:-}"

if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "Uso: ./scripts/restore_db.sh backups/calceletrica_AAAAMMDD_HHMMSS.dump [--yes]" >&2
  exit 1
fi

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  sha256sum -c "${DUMP_FILE}.sha256"
fi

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

POSTGRES_DB="$(read_env POSTGRES_DB calceletrica)"
POSTGRES_USER="$(read_env POSTGRES_USER postgres)"
PG_SERVICE="$(read_env PG_SERVICE db)"

docker compose exec -T "$PG_SERVICE" pg_restore --list < "$DUMP_FILE" > /dev/null

if [[ "$AUTO_YES" != "--yes" ]]; then
  echo "ATENÇÃO: isso vai sobrescrever os dados atuais do banco '${POSTGRES_DB}'."
  read -r -p "Digite RESTAURAR para confirmar: " CONF
  if [[ "$CONF" != "RESTAURAR" ]]; then
    echo "Cancelado."
    exit 0
  fi
fi

docker compose exec -T "$PG_SERVICE" pg_restore \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl < "$DUMP_FILE"

echo "OK: restauração concluída a partir de ${DUMP_FILE}."
