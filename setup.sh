#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

ENV_FILE="$ROOT_DIR/.env"
ENV_EXAMPLE="$ROOT_DIR/.env.example"
CERTS_DIR="$ROOT_DIR/infra/certs"
CERT_FULLCHAIN="$CERTS_DIR/fullchain.pem"
CERT_PRIVKEY="$CERTS_DIR/privkey.pem"
GHCR_COMPOSE="docker-compose.ghcr.yml"
USE_PULL=false

usage() {
  cat <<'USAGE'
Uso: ./setup.sh [--pull]

  (sem opções)  constrói as imagens neste servidor e sobe o sistema
  --pull        baixa as imagens prontas do GHCR e sobe o sistema sem compilar
  -h, --help    mostra esta ajuda
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pull) USE_PULL=true ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Erro: opção desconhecida: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Erro: comando obrigatório não encontrado: $1" >&2
    exit 1
  fi
}

env_value() {
  grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d "\"'" || true
}

# Grava COMPOSE_FILE no .env sem tocar nas demais linhas; valor vazio remove a linha
save_compose_file() {
  local tmp
  tmp="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"
  cp -p "$ENV_FILE" "$tmp"
  awk -v value="$1" '
    /^COMPOSE_FILE=/ { next }
    { print }
    END { if (value != "") print "COMPOSE_FILE=" value }
  ' "$ENV_FILE" > "$tmp"
  mv "$tmp" "$ENV_FILE"
}

# Prefixo do endereço: vazio para a raiz ou, por exemplo, /eletrica. O ambiente prevalece sobre o .env, como no Compose
base_path() {
  local path="${BASE_PATH-$(env_value BASE_PATH)}"
  path="$(sed -E 's#^[[:space:]/]+##; s#[[:space:]/]+$##' <<<"$path")"
  echo "${path:+/$path}"
}

# Endereço mais provável de acesso: domínio ou IP informados, endereço público do .env ou IP do servidor
access_url() {
  local host="${TLS_DOMAIN:-${TLS_IP:-}}" public_url base_path
  base_path="$(base_path)"
  public_url="$(env_value APP_PUBLIC_URL)"
  if [[ -z "$host" && -n "$public_url" ]]; then
    echo "${public_url%/}${base_path}"
    return
  fi
  [[ -n "$host" ]] || host="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  [[ "$host" != *:* ]] || host="[$host]"
  echo "https://${host:-localhost}${base_path}"
}

# Cria a conta administradora se o banco não tiver nenhuma. Não interrompe o setup: o sistema já está no ar.
create_initial_admin() {
  local output
  echo "[+] Verificando a conta administradora..."
  if ! docker compose up -d --no-build --wait --wait-timeout 180 backend ||
    ! output="$(docker compose exec -T backend python -m app.cli.create_admin </dev/null)"; then
    ADMIN_STATUS="error"
    return
  fi
  ADMIN_STATUS="$(sed -n 's/^status=//p' <<<"$output")"
  ADMIN_EMAIL="$(sed -n 's/^email=//p' <<<"$output")"
  ADMIN_PASSWORD="$(sed -n 's/^password=//p' <<<"$output")"
}

print_credentials() {
  cat <<CREDENTIALS

============================================================
  CONTA ADMINISTRADORA CRIADA
============================================================
  Endereço: $(access_url)
  E-mail:   $ADMIN_EMAIL
  Senha:    $1

  Guarde a senha agora: ela não será exibida novamente.
  Após o primeiro login, altere a senha em "Minha conta" e
  ative a verificação em duas etapas (2FA): primeiro em
  "Configurações", depois em "Minha conta".
============================================================

CREDENTIALS
}

report_admin() {
  case "$ADMIN_STATUS" in
    created)
      # Direto no terminal, para a senha não ir parar em arquivo se a saída for redirecionada
      if (: >/dev/tty) 2>/dev/null; then
        print_credentials "$ADMIN_PASSWORD" >/dev/tty
      else
        print_credentials "(não exibida: a execução não tem um terminal)"
        echo "Para definir a senha, execute em um terminal: ./scripts/reset_password.sh $ADMIN_EMAIL --senha"
      fi
      ;;
    exists)
      echo "[OK] O banco já possui administrador configurado."
      ;;
    email_taken)
      echo "Aviso: não há administrador, e admin@calceletrica.com já pertence a uma conta comum, que não foi alterada." >&2
      echo "Para promover uma conta, veja \"Painel do administrador\" no README.md." >&2
      ;;
    *)
      echo "Aviso: não foi possível verificar ou criar a conta administradora." >&2
      echo "Confira 'docker compose logs backend' e a versão da imagem, e execute o setup novamente." >&2
      ;;
  esac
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

# 3. Garantir diretório webroot do Certbot e subir a stack
mkdir -p "$ROOT_DIR/infra/certbot/www"
SAVED_COMPOSE_FILE="$(env_value COMPOSE_FILE)"

if [[ "$USE_PULL" == true ]]; then
  if [[ -n "$(base_path)" ]]; then
    echo "Erro: a imagem pronta do frontend só funciona na raiz, e BASE_PATH=$(base_path) exige compilar." >&2
    echo "Execute ./setup.sh sem --pull; nenhum container foi alterado." >&2
    exit 1
  fi

  # Mantém os overrides já ativos, como o docker-compose.smtp.yml
  FILES="${COMPOSE_FILE:-$SAVED_COMPOSE_FILE}"
  if [[ -z "$FILES" ]]; then
    FILES="docker-compose.yml"
    [[ ! -f docker-compose.override.yml ]] || FILES="$FILES:docker-compose.override.yml"
  fi
  [[ ":$FILES:" == *":$GHCR_COMPOSE:"* ]] || FILES="$FILES:$GHCR_COMPOSE"
  export COMPOSE_FILE="$FILES"

  echo "[+] Baixando as imagens prontas..."
  if ! docker compose pull; then
    echo "Erro: não foi possível baixar as imagens; nenhum container foi alterado." >&2
    echo "Se os pacotes do GHCR forem privados, execute antes: docker login ghcr.io" >&2
    echo "Para compilar neste servidor, execute ./setup.sh sem --pull." >&2
    exit 1
  fi

  # Sem isto, os próximos comandos "docker compose" voltariam a compilar
  if [[ "$SAVED_COMPOSE_FILE" != "$FILES" ]]; then
    save_compose_file "$FILES"
    echo "[OK] COMPOSE_FILE=$FILES gravado no .env."
  fi

  echo "[+] Subindo stack Docker Compose (imagens prontas)..."
  docker compose up -d --no-build
  # O Nginx guarda o IP dos containers, que muda quando eles são recriados
  if docker compose ps --status running --services | grep -x nginx >/dev/null; then
    docker compose restart nginx
  fi
else
  if [[ ":$SAVED_COMPOSE_FILE:" == *":$GHCR_COMPOSE:"* ]]; then
    FILES=":$SAVED_COMPOSE_FILE:"
    FILES="${FILES//:$GHCR_COMPOSE:/:}"
    FILES="${FILES#:}"
    FILES="${FILES%:}"
    [[ "$FILES" != "docker-compose.yml" ]] || FILES=""
    save_compose_file "$FILES"
    echo "[OK] $GHCR_COMPOSE retirado do .env: as imagens serão compiladas neste servidor."
  fi
  echo "[+] Subindo stack Docker Compose (build + start)..."
  docker compose up -d --build
fi

# 4. Criar a conta administradora inicial (idempotente — nunca altera contas existentes)
create_initial_admin

echo "[OK] Setup concluído. Status dos serviços:"
docker compose ps
report_admin
