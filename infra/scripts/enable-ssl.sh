#!/usr/bin/env bash
set -Eeuo pipefail

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

usage() {
  echo "Uso: $0 <dominio> <email>" >&2
  echo "Exemplo: $0 app.seudominio.com.br admin@seudominio.com.br" >&2
  exit 1
}

if [[ $# -ne 2 ]]; then
  usage
fi

DOMAIN="$1"
EMAIL="$2"

if ! [[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$ ]]; then
  echo "Erro: domínio inválido ('$DOMAIN'). Informe um FQDN válido (ex.: app.seudominio.com.br)." >&2
  exit 1
fi

if ! [[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]; then
  echo "Erro: e-mail inválido ('$EMAIL')." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "Erro: Docker e Docker Compose v2 são obrigatórios." >&2
  exit 1
fi

if ! docker compose ps --status running --services | grep -qx "nginx"; then
  echo "Erro: o container 'nginx' precisa estar em execução antes de emitir o certificado." >&2
  echo "Suba a stack com: docker compose up -d" >&2
  exit 1
fi

CERTBOT_WWW="$ROOT_DIR/infra/certbot/www"
CERTBOT_CONF="$ROOT_DIR/infra/certbot/conf"
CERTS_DIR="$ROOT_DIR/infra/certs"

mkdir -p "$CERTBOT_WWW" "$CERTBOT_CONF" "$CERTS_DIR"

echo "[+] Solicitando certificado Let's Encrypt para '${DOMAIN}'..."
docker run --rm \
  -v "${CERTBOT_WWW}:/var/www/certbot" \
  -v "${CERTBOT_CONF}:/etc/letsencrypt" \
  certbot/certbot certonly \
  --webroot -w /var/www/certbot \
  -d "$DOMAIN" \
  --email "$EMAIL" \
  --agree-tos \
  --no-eff-email \
  --non-interactive

LIVE_DIR="${CERTBOT_CONF}/live/${DOMAIN}"
SRC_FULLCHAIN="${LIVE_DIR}/fullchain.pem"
SRC_PRIVKEY="${LIVE_DIR}/privkey.pem"

if [[ ! -r "$SRC_FULLCHAIN" || ! -r "$SRC_PRIVKEY" ]]; then
  echo "Erro: certificados gerados não encontrados em ${LIVE_DIR}." >&2
  exit 1
fi

TMP_FULLCHAIN="$(mktemp "${CERTS_DIR}/.fullchain.tmp.XXXXXX")"
TMP_PRIVKEY="$(mktemp "${CERTS_DIR}/.privkey.tmp.XXXXXX")"
trap 'rm -f "$TMP_FULLCHAIN" "$TMP_PRIVKEY"' EXIT

(
  umask 077
  cp -L "$SRC_PRIVKEY" "$TMP_PRIVKEY"
  chmod 600 "$TMP_PRIVKEY"
)
cp -L "$SRC_FULLCHAIN" "$TMP_FULLCHAIN"
chmod 644 "$TMP_FULLCHAIN"

mv "$TMP_FULLCHAIN" "${CERTS_DIR}/fullchain.pem"
mv "$TMP_PRIVKEY" "${CERTS_DIR}/privkey.pem"
trap - EXIT

printf '%s\n' "$DOMAIN" > "${ROOT_DIR}/infra/certbot/.active_domain"

echo "[+] Validando e recarregando Nginx sem downtime..."
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload

echo "[OK] SSL Let's Encrypt ativado com sucesso para https://${DOMAIN}."
echo "Dica: agende ./infra/scripts/renew-ssl.sh no crontab para renovação automática."
