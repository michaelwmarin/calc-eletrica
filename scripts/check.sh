#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== [1/3] Frontend ESLint + TypeScript ==="
docker build --target builder -t calc-eletrica-frontend:check ./frontend
docker run --rm -e HOME=/tmp calc-eletrica-frontend:check sh -c '
  npm run lint &&
  npx tsc --noEmit --incremental false
'

echo "=== [2/3] Backend ruff + pytest ==="
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test sh -c '
  ruff check --no-cache . &&
  python -m pytest -v
'

if [[ "${1:-}" != "--fast" ]]; then
  echo "=== [3/3] Docker Compose Build ==="
  docker compose build backend frontend
fi

echo "OK: pipeline concluído sem erros."
