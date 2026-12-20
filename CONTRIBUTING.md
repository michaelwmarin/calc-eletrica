# Como Contribuir

1. Faça um *fork* e crie uma branch a partir de `main`.
2. Preserve `enforce_csrf`, validação Pydantic com limites explícitos, auditoria sem segredos e os helpers em `frontend/src/lib/api.ts`.
3. Antes de abrir um *Pull Request*, rode `./scripts/check.sh --fast` e confirme que `.env`, `backups/` e chaves não entram no diff.
