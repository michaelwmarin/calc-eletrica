#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

ENV_FILE="$ROOT_DIR/.env"
ENV_EXAMPLE="$ROOT_DIR/.env.example"
CERTS_DIR="$ROOT_DIR/infra/certs"
CERT_FULLCHAIN="$CERTS_DIR/fullchain.pem"
CERT_PRIVKEY="$CERTS_DIR/privkey.pem"

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Erro: comando obrigatório não encontrado: $1" >&2
    exit 1
  fi
}

require_cmd openssl
require_cmd docker

if ! docker compose version >/dev/null 2>&1; then
  echo "Erro: 'docker compose' (plugin v2) não encontrado." >&2
  exit 1
fi

# 1. Gerar .env a partir de .env.example (idempotente — nunca sobrescreve .env existente)
if [[ -f "$ENV_FILE" ]]; then
  echo "[OK] .env já existe — preservado sem alterações."
else
  if [[ ! -f "$ENV_EXAMPLE" ]]; then
    echo "Erro: arquivo $ENV_EXAMPLE não encontrado." >&2
    exit 1
  fi

  echo "[+] Gerando .env com segredos aleatórios fortes a partir de .env.example..."
  SECRET_KEY="$(openssl rand -hex 32)"
  PAYMENT_WEBHOOK_SECRET="$(openssl rand -hex 32)"
  # Senhas hex de 192 bits evitam caracteres reservados em URLs (DATABASE_URL / REDIS_URL)
  POSTGRES_PASSWORD="$(openssl rand -hex 24)"
  REDIS_PASSWORD="$(openssl rand -hex 24)"

  TMP_ENV="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"
  trap 'rm -f "$TMP_ENV"' EXIT

  (
    umask 077
    sed \
      -e "s|^SECRET_KEY=.*|SECRET_KEY=${SECRET_KEY}|" \
      -e "s|^PAYMENT_WEBHOOK_SECRET=.*|PAYMENT_WEBHOOK_SECRET=${PAYMENT_WEBHOOK_SECRET}|" \
      -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${POSTGRES_PASSWORD}|" \
      -e "s|^DATABASE_URL=.*|DATABASE_URL=postgresql+asyncpg://calc_app_user:${POSTGRES_PASSWORD}@postgres:5432/calc_eletrica|" \
      -e "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=${REDIS_PASSWORD}|" \
      -e "s|^REDIS_URL=.*|REDIS_URL=redis://:${REDIS_PASSWORD}@redis:6379/0|" \
      "$ENV_EXAMPLE" > "$TMP_ENV"
    chmod 600 "$TMP_ENV"
    mv "$TMP_ENV" "$ENV_FILE"
  )
  trap - EXIT
  echo "[OK] .env criado com permissão 600 e segredos sincronizados."
fi

# 2. Gerar certificado TLS autoassinado caso não exista (idempotente)
if [[ -f "$CERT_FULLCHAIN" && -f "$CERT_PRIVKEY" ]]; then
  echo "[OK] Certificados TLS já existem em infra/certs/ — preservados sem alterações."
else
  echo "[+] Gerando certificado TLS autoassinado em infra/certs/..."
  mkdir -p "$CERTS_DIR"

  SAN_ENTRIES="DNS:localhost,IP:127.0.0.1"
  if [[ -n "${TLS_DOMAIN:-}" ]]; then
    SAN_ENTRIES="${SAN_ENTRIES},DNS:${TLS_DOMAIN}"
  fi
  if [[ -n "${TLS_IP:-}" ]]; then
    SAN_ENTRIES="${SAN_ENTRIES},IP:${TLS_IP}"
  fi

  CN_VALUE="${TLS_DOMAIN:-localhost}"

  (
    umask 077
    openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
      -keyout "$CERT_PRIVKEY" \
      -out "$CERT_FULLCHAIN" \
      -subj "/CN=${CN_VALUE}" \
      -addext "subjectAltName=${SAN_ENTRIES}" \
      >/dev/null 2>&1
    chmod 600 "$CERT_PRIVKEY"
    chmod 644 "$CERT_FULLCHAIN"
  )
  echo "[OK] Certificado TLS gerado em infra/certs/ (chave privada com permissão 600)."
fi

# 3. Garantir diretório webroot do Certbot e subir a stack com build
mkdir -p "$ROOT_DIR/infra/certbot/www"
echo "[+] Subindo stack Docker Compose (build + start)..."
docker compose up -d --build

echo "[OK] Setup concluído. Status dos serviços:"
docker compose ps
