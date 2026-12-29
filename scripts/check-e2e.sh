#!/usr/bin/env bash
# Testes de interface (Playwright), no servidor local e no GitHub Actions. Requer Docker e openssl.
# Sobe PostgreSQL, Redis, backend, frontend e proxy descartáveis, sob /eletrica, e remove tudo ao terminar.
#
# Isolamento: todos os containers dividem uma rede sem interface além da própria máquina (--network none).
# Não há porta publicada nem caminho até outros containers, e o .env e os docker-compose*.yml não são lidos.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

case "${1:-}" in
  -h|--help)
    echo "Uso: ./scripts/check-e2e.sh [argumentos do Playwright]"
    echo "  Ex.: ./scripts/check-e2e.sh tests/admin.spec.ts --project=desktop"
    echo "  E2E_WORKERS   testes em paralelo (padrão: 2)"
    echo "  Em caso de falha, capturas, traces e logs ficam em e2e/test-results/"
    exit 0
    ;;
esac

RUN="ce-e2e-$$-$RANDOM"
LABEL="calc-eletrica.e2e=$RUN"
RESULTS="$ROOT_DIR/e2e/test-results"
CERTS="$(mktemp -d)"
STARTED=$SECONDS

cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  # Só os containers desta execução, pelo rótulo exclusivo
  local ids
  ids=$(docker ps -aq --filter "label=$LABEL")
  # shellcheck disable=SC2086
  [ -z "$ids" ] || docker rm -fv $ids >/dev/null || rc=1
  rm -rf "$CERTS"
  [ "$rc" -ne 0 ] || rm -rf "$RESULTS"
  echo "==> Ambiente temporário removido ($((SECONDS - STARTED)) s)."
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "==> 1/4 Imagens..."
# Construídas como em produção, com a tag "e2e": as "latest" locais não mudam
PIDS=()
docker build -q -t calc-eletrica-backend:e2e ./backend >/dev/null &
PIDS+=($!)
docker build -q -t calc-eletrica-frontend:e2e --build-arg BASE_PATH=/eletrica ./frontend >/dev/null &
PIDS+=($!)
docker build -q -t calc-eletrica-e2e:latest ./e2e >/dev/null &
PIDS+=($!)
for pid in "${PIDS[@]}"; do wait "$pid"; done

echo "==> 2/4 Ambiente temporário..."
# Segredos desta execução. Passados pelo nome, não aparecem na lista de processos
POSTGRES_PASSWORD=$(openssl rand -hex 16)
REDIS_PASSWORD=$(openssl rand -hex 16)
SECRET_KEY=$(openssl rand -hex 32)
PAYMENT_WEBHOOK_SECRET=$(openssl rand -hex 32)
E2E_PASSWORD=$(openssl rand -hex 16)
DATABASE_URL="postgresql+asyncpg://e2e:${POSTGRES_PASSWORD}@127.0.0.1:5432/calc_eletrica_e2e"
REDIS_URL="redis://:${REDIS_PASSWORD}@127.0.0.1:6379/0"
export POSTGRES_PASSWORD REDIS_PASSWORD SECRET_KEY PAYMENT_WEBHOOK_SECRET E2E_PASSWORD DATABASE_URL REDIS_URL
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost" \
  -keyout "$CERTS/key.pem" -out "$CERTS/cert.pem" 2>/dev/null

# start <nome> <rede> [opções do docker run]
start() {
  local name=$1 network=$2
  shift 2
  docker run -d --name "$RUN-$name" --label "$LABEL" --network "$network" "$@" >/dev/null
}

wait_for() {
  local what=$1
  shift
  for _ in $(seq 120); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 0.5
  done
  echo "[ERRO] $what não respondeu em 60 s." >&2
  docker logs --tail 30 "$RUN-$what" >&2 || true
  return 1
}

NET="container:$RUN-postgres"
start postgres none --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=e2e -e POSTGRES_DB=calc_eletrica_e2e -e POSTGRES_PASSWORD postgres:16-alpine
# Nada mais sobe se houver saída para a rede: só a interface local e nenhuma rota
if [ "$(docker exec "$RUN-postgres" sh -c 'tail -n +2 /proc/net/route | wc -l')" -ne 0 ]; then
  echo "[ERRO] O ambiente temporário tem saída para a rede." >&2
  exit 1
fi
start redis "$NET" --tmpfs /data -e REDIS_PASSWORD redis:7-alpine \
  sh -c 'printf "bind 127.0.0.1\nsave \"\"\nrequirepass %s\n" "$REDIS_PASSWORD" | exec redis-server -'
# Pelo TCP: durante a preparação do banco, o PostgreSQL só atende pelo socket
wait_for postgres docker exec "$RUN-postgres" pg_isready -q -h 127.0.0.1 -U e2e -d calc_eletrica_e2e

# Mesmo endurecimento do docker-compose.yml. Os limites de tentativas têm testes próprios no backend
BACKEND=(--read-only --tmpfs /tmp --tmpfs /app/data/logos:uid=10001,gid=10001 --cap-drop ALL
  -e APP_ENV=production -e BASE_PATH=/eletrica -e PUBLIC_APP_URL=https://localhost:8443 -e LOGOS_DIR=/app/data/logos
  -e RATE_LIMIT_LOGIN_MAX=1000 -e RATE_LIMIT_LOGIN_ACCOUNT_MAX=1000 -e RATE_LIMIT_REGISTER_MAX=1000
  -e DATABASE_URL -e REDIS_URL -e SECRET_KEY -e PAYMENT_WEBHOOK_SECRET)
docker run --rm --name "$RUN-migrate" --label "$LABEL" --network "$NET" "${BACKEND[@]}" \
  calc-eletrica-backend:e2e alembic upgrade head
docker run --rm -i --name "$RUN-seed" --label "$LABEL" --network "$NET" "${BACKEND[@]}" -e E2E_PASSWORD \
  calc-eletrica-backend:e2e python - < e2e/seed.py

start api "$NET" "${BACKEND[@]}" calc-eletrica-backend:e2e
start web "$NET" calc-eletrica-frontend:e2e
start proxy "$NET" -v "$ROOT_DIR/e2e/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$CERTS:/certs:ro" nginx:1.27-alpine
wait_for api docker exec "$RUN-proxy" wget -q --no-check-certificate -O /dev/null https://127.0.0.1:8443/eletrica/api/health
wait_for web docker exec "$RUN-proxy" wget -q --no-check-certificate -O /dev/null https://127.0.0.1:8443/eletrica

echo "==> 3/4 Playwright..."
rm -rf "$RESULTS"
mkdir -p "$RESULTS"
RC=0
docker run --rm --init --name "$RUN-playwright" --label "$LABEL" --network "$NET" \
  --user "$(id -u):$(id -g)" --cpus 2 --shm-size 512m -e HOME=/tmp -e CI -e E2E_WORKERS -e E2E_PASSWORD \
  -v "$ROOT_DIR/e2e/playwright.config.ts:/e2e/playwright.config.ts:ro" \
  -v "$ROOT_DIR/e2e/support:/e2e/support:ro" -v "$ROOT_DIR/e2e/tests:/e2e/tests:ro" \
  -v "$RESULTS:/e2e/test-results" \
  calc-eletrica-e2e:latest npx playwright test "$@" || RC=$?

echo "==> 4/4 Logs do servidor..."
for name in api web; do
  docker logs "$RUN-$name" > "$RESULTS/$name.log" 2>&1
  if grep -nE 'Traceback|não gravada|não executada|" 5[0-9]{2}|⨯' "$RESULTS/$name.log" >&2; then
    echo "[ERRO] O serviço $name registrou erros." >&2
    [ "$RC" -ne 0 ] || RC=1
  fi
done
# Os e-mails dos testes e a senha não podem aparecer em nenhum log do servidor
if grep -nE "@example\.com|$E2E_PASSWORD" "$RESULTS/api.log" "$RESULTS/web.log" >&2; then
  echo "[ERRO] Há dados pessoais ou senha nos logs do servidor." >&2
  [ "$RC" -ne 0 ] || RC=1
fi

if [ "$RC" -ne 0 ]; then
  echo "FALHA: veja capturas, traces e logs em e2e/test-results/." >&2
  exit "$RC"
fi
echo "OK: todos os testes de interface passaram."
