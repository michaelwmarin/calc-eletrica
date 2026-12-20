#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== [1/3] Frontend ESLint + TypeScript ==="
tar -C frontend --exclude=node_modules --exclude=.next -cf - . \
  | docker run --rm -i -e HOME=/tmp calc-eletrica-frontend:latest sh -c '
    rm -rf /app/src /app/public &&
    tar -xf - -C /app &&
    npm run lint &&
    npx tsc --noEmit --incremental false
  '

echo "=== [2/3] Backend pytest ==="
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v

if [[ "${1:-}" != "--fast" ]]; then
  echo "=== [3/3] Docker Compose Build ==="
  docker compose build backend frontend
fi

echo "OK: pipeline concluído sem erros."
