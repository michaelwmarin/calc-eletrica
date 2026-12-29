#!/usr/bin/env bash
# Aplica as migrações do banco, com backup antes de qualquer alteração.
# Adota bancos criados antes do Alembic, somente se o esquema for o esperado.
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# --no-deps e --no-recreate: não mexe nos containers que já existem
backend() {
  docker compose run --rm --no-deps -T backend "$@" </dev/null
}

docker compose up -d --no-build --no-recreate --wait --wait-timeout 180 postgres

if ! OUTPUT="$(backend python -m app.cli.migrate status)"; then
  echo "Erro: não foi possível consultar o banco. Nada foi alterado." >&2
  echo "Confira se a imagem do backend é a da versão nova: docker compose pull ou docker compose build backend." >&2
  exit 1
fi
STATUS="$(sed -n 's/^status=//p' <<<"$OUTPUT")"

case "$STATUS" in
  current)
    echo "[OK] O banco já está atualizado."
    exit 0
    ;;
  newer)
    echo "[OK] O banco está em uma versão mais nova que a deste código. Nada a aplicar."
    exit 0
    ;;
  empty)
    ;;
  legacy|pending)
    echo "[+] Fazendo o backup antes de alterar o banco..."
    ./scripts/backup_db.sh
    ;;
  incomplete)
    echo "Erro: o banco foi criado antes do controle de migrações, e o esquema é diferente do esperado." >&2
    echo "As diferenças estão listadas acima. Nada foi alterado." >&2
    echo "Veja \"Migrações do banco\" no README.md." >&2
    exit 1
    ;;
  *)
    echo "Erro: situação do banco não reconhecida: '$STATUS'. Nada foi alterado." >&2
    exit 1
    ;;
esac

if [[ "$STATUS" == legacy ]]; then
  echo "[+] Registrando a revisão inicial no banco existente..."
  backend python -m app.cli.migrate adopt
fi
echo "[+] Aplicando as migrações..."
backend alembic upgrade head
echo "[OK] Banco atualizado. Para iniciar a versão nova: docker compose up -d"
