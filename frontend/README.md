# CalcElétrica: frontend

Interface web em Next.js (App Router), React, TypeScript e Tailwind CSS.

```bash
npm ci
npm run dev                             # http://localhost:3000
npm run lint
npx tsc --noEmit --incremental false
npm run build
```

As chamadas à API usam o prefixo `/api` e dependem do proxy Nginx do Compose. Consulte o [README principal](../README.md).

## Organização

- `src/app/`: páginas (obras, obra, diagramas, conta, acesso).
- `src/components/`: cabeçalho, marca, distribuição por fase, diagrama do quadro e exportação do memorial.
- `src/data/diagrams.ts`: catálogo de esquemas.
- `src/lib/api.ts`: requisições com CSRF, upload e download.
- `src/lib/format.ts`: formatação numérica, rótulos e cores de fase.
- `src/app/globals.css`: paleta e classes de interface (`panel`, `btn`, `control`, `data-table`).
