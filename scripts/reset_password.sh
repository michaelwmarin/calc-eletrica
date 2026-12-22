#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

usage() {
  cat >&2 <<'USO'
Uso:
  ./scripts/reset_password.sh <email> [https://endereco-do-sistema]   gera um link temporário
  ./scripts/reset_password.sh <email> --senha                         define a nova senha diretamente
  ./scripts/reset_password.sh <email> --desativar-2fa                 remove a verificação em duas etapas

O endereço pode ser omitido se o endereço público estiver definido no painel ou no .env.
USO
  exit 1
}

[[ $# -ge 1 && $# -le 2 && "$1" != -* ]] || usage
EMAIL="$1"
OPTION="${2:-}"
CLI=(docker compose exec -T backend python -m app.cli.reset_password)

if [[ "$OPTION" == "--senha" ]]; then
  # A senha segue pela entrada padrão para não aparecer no histórico nem na lista de processos.
  IFS= read -r -s -p "Nova senha: " PASSWORD; echo >&2
  IFS= read -r -s -p "Confirmar nova senha: " CONFIRMATION; echo >&2
  if [[ "$PASSWORD" != "$CONFIRMATION" ]]; then
    echo "Erro: as senhas não conferem." >&2
    exit 1
  fi
  printf '%s\n' "$PASSWORD" | "${CLI[@]}" --set-password -- "$EMAIL"
elif [[ "$OPTION" == "--desativar-2fa" ]]; then
  "${CLI[@]}" --disable-2fa -- "$EMAIL" </dev/null
elif [[ -z "$OPTION" ]]; then
  "${CLI[@]}" -- "$EMAIL" </dev/null
elif [[ "$OPTION" =~ ^https?://[^/[:space:]]+/?$ ]]; then
  "${CLI[@]}" --url "$OPTION" -- "$EMAIL" </dev/null
else
  usage
fi
