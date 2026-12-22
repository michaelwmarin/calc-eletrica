#!/usr/bin/env bash
set -Eeuo pipefail

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

CERTBOT_WWW="$ROOT_DIR/infra/certbot/www"
CERTBOT_CONF="$ROOT_DIR/infra/certbot/conf"
CERTS_DIR="$ROOT_DIR/infra/certs"
ACTIVE_DOMAIN_FILE="$ROOT_DIR/infra/certbot/.active_domain"

if [[ ! -d "${CERTBOT_CONF}/live" ]]; then
  echo "[INFO] Nenhum certificado Let's Encrypt encontrado em infra/certbot/conf/live. Nada a renovar."
  exit 0
fi

DOMAIN=""
if [[ -f "$ACTIVE_DOMAIN_FILE" ]]; then
  DOMAIN="$(tr -d '[:space:]' < "$ACTIVE_DOMAIN_FILE")"
fi

if [[ -z "$DOMAIN" || ! -d "${CERTBOT_CONF}/live/${DOMAIN}" ]]; then
  for dir in "${CERTBOT_CONF}"/live/*/; do
    [[ -d "$dir" ]] || continue
    cand="$(basename "$dir")"
    if [[ -f "${dir}/fullchain.pem" && -f "${dir}/privkey.pem" ]]; then
      DOMAIN="$cand"
      break
    fi
  done
fi

if [[ -z "$DOMAIN" ]]; then
  echo "[INFO] Nenhum domínio ativo em infra/certbot/conf/live. Nada a renovar."
  exit 0
fi

if ! docker compose ps --status running --services | grep -qx "nginx"; then
  echo "Erro: container 'nginx' não está em execução; renovação abortada." >&2
  exit 1
fi

mkdir -p "$CERTBOT_WWW" "$CERTS_DIR"

echo "[$(date -Is)] Verificando renovação Let's Encrypt para '${DOMAIN}'..."
docker run --rm \
  -v "${CERTBOT_WWW}:/var/www/certbot" \
  -v "${CERTBOT_CONF}:/etc/letsencrypt" \
  certbot/certbot renew \
  --webroot -w /var/www/certbot \
  --quiet

SRC_FULLCHAIN="${CERTBOT_CONF}/live/${DOMAIN}/fullchain.pem"
SRC_PRIVKEY="${CERTBOT_CONF}/live/${DOMAIN}/privkey.pem"
DST_FULLCHAIN="${CERTS_DIR}/fullchain.pem"
DST_PRIVKEY="${CERTS_DIR}/privkey.pem"

if [[ ! -r "$SRC_FULLCHAIN" || ! -r "$SRC_PRIVKEY" ]]; then
  echo "Erro: arquivos renovados não encontrados para '${DOMAIN}'." >&2
  exit 1
fi

if [[ -f "$DST_FULLCHAIN" && -f "$DST_PRIVKEY" ]] \
  && cmp -s "$SRC_FULLCHAIN" "$DST_FULLCHAIN" \
  && cmp -s "$SRC_PRIVKEY" "$DST_PRIVKEY"; then
  echo "[$(date -Is)] Certificado de '${DOMAIN}' ainda válido; nenhuma alteração necessária."
  exit 0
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

mv "$TMP_FULLCHAIN" "$DST_FULLCHAIN"
mv "$TMP_PRIVKEY" "$DST_PRIVKEY"
trap - EXIT

echo "[$(date -Is)] Certificado atualizado em infra/certs/. Recarregando Nginx..."
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload
echo "[$(date -Is)] OK: renovação aplicada sem downtime para '${DOMAIN}'."
