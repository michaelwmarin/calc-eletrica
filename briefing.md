# CalcElétrica — Briefing Técnico e Operacional

> Atualizado em: 2026-12-19 (America/Sao_Paulo)  
> Repositório local: `~/projetos/calc-eletrica` (WSL2 `MICHAEL-NOT`)

## 1. Visão Geral

**CalcElétrica** é uma plataforma web para eletricistas e projetistas realizarem dimensionamento elétrico conforme referência **ABNT NBR 5410** (cobre PVC 70 °C, método B1, queda de tensão terminal máxima de 4%), com geração de lista de materiais por cor, equilíbrio de fases, diagrama esquemático do QDC em trilho DIN e exportação de memorial técnico em PDF com identidade visual própria.

## 2. Stack e Arquitetura

| Camada | Tecnologia | Observações |
| --- | --- | --- |
| Proxy / TLS | Nginx `1.27.5` (Alpine) | Terminação HTTPS (`https://localhost`, `https://app.exemplo.local`), proxy `/api` → `backend` e repasse de IP |
| Backend | Python `3.12.16` (`python:3.12-slim`), FastAPI, SQLAlchemy async, Pydantic | ReportLab (PDF A4 retrato/paisagem) e Pillow (normalização de logo) |
| Frontend | Node `22` (`node:22-alpine`), Next.js, TypeScript, Tailwind CSS | Tema dark padronizado (`slate-950` / `slate-900/95`), ícones SVG vetoriais (sem emojis), controles `h-[38px]` |
| Banco | PostgreSQL (`calc_eletrica`, serviço `postgres`) | Usuário `calc_app_user` (variáveis no `.env`) |
| Cache / Limites | Redis (serviço `redis`) | *Rate limiting* com suporte a `fail_open` e `fail_closed` |
| Volumes | `calc-eletrica_logos_data` → `/app/data/logos` | `LOGOS_DIR=/app/data/logos`; imagens `user_<hash>.png` com permissão `600` |
| Testes | `pytest` (`9.2.0`) via imagem `calc-eletrica-backend:test` | **36 testes aprovados** |

### Particularidades do Ambiente WSL

- `python3` **não** está instalado no host WSL — validações de sintaxe e `pytest` rodam dentro do container Docker (`docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test ...`).
- `node` está disponível no host WSL (usado para patches rápidos).
- Containers do Compose: `postgres`, `redis`, `backend`, `frontend` e `nginx`.
- Variáveis sensíveis ficam apenas em `.env` (não versionar nem exibir valores em logs ou comandos).

## 3. Estrutura Principal

```text
calc-eletrica/
├── backend/
│   ├── app/
│   │   ├── main.py                      # Lifespan, migrações idempotentes e registro de routers
│   │   ├── models/
│   │   │   ├── user.py                  # users (+ rt_nome, rt_registro)
│   │   │   ├── project.py               # projects e circuits
│   │   │   └── subscription.py          # modelo presente no diretório
│   │   ├── schemas/
│   │   │   ├── auth.py                  # Register, Login, UserResponse (+ rt_nome, rt_registro)
│   │   │   └── electrical.py            # schemas de projeto, circuito e cálculo
│   │   ├── api/v1/
│   │   │   ├── auth.py                  # login, logout, me
│   │   │   ├── logo.py                  # status, upload, leitura e remoção de logo
│   │   │   ├── profile.py               # GET/PUT /v1/profile/rt
│   │   │   └── projects.py              # CRUD, cálculo, templates e exportação PDF
│   │   └── services/
│   │       ├── nbr5410.py               # Motor de cálculo (Tabela 58, equilíbrio, proteção geral)
│   │       ├── logo_storage.py          # Validação/normalização Pillow (máx. 2 MB, PNG RGB)
│   │       ├── pdf_report.py            # ReportLab BaseDocTemplate (retrato + anexo QDC paisagem)
│   │       └── project_templates.py     # 3 obras-modelo (apto-2q, casa-3q, loja-comercial)
│   └── tests/
│       ├── test_nbr5410.py
│       ├── test_pdf_and_logo.py
│       ├── test_profile_rt.py
│       ├── test_project_templates.py
│       └── test_security.py
├── frontend/src/
│   ├── app/
│   │   ├── page.tsx                     # Landing Page padronizada com prévia ilustrativa
│   │   ├── login/                       # Login e cadastro
│   │   ├── dashboard/page.tsx           # KPIs, nova obra, obras-modelo, filtro e exclusão
│   │   └── projeto/[id]/                # Tela de dimensionamento e ações da obra
│   ├── components/
│   │   └── ProjectReportActions.tsx     # Modal Configurar PDF (logo, RT/conta, extras, paisagem)
│   └── lib/api.ts                       # Wrapper fetch/upload/download com CSRF automático
└── scripts/
    └── backup_db.sh                     # Backup unificado PostgreSQL + logos_data + SHA-256

```

## 4. Banco de Dados (Tabelas Principais)

* **`users`**: `id`, `nome`, `email` (único), `password_hash`, `role`, `is_active`, `rt_nome` (`VARCHAR(120)`, nulo), `rt_registro` (`VARCHAR(60)`, nulo), `created_at`.
* Migração idempotente no startup via `ALTER TABLE users ADD COLUMN IF NOT EXISTS` em `backend/app/main.py`.


* **`projects`**: `id`, `user_id` (FK `CASCADE`), `nome_obra` (150), `tipo_local`, `sistema`, `tensao_nominal`, `distancia_entrada_m`, `cabo_entrada_mm2` (nulo), `created_at`.
* **`circuits`**: `id`, `project_id` (FK `CASCADE`), `comodo` (80), `nome` (120), `tipo`, `potencia_w`, `tensao_v`, `fator_potencia`, `distancia_m`, `polos`, `fct`, `fca`, `exige_dr`.

## 5. Rotas da API (prefixo `/api` no Nginx)

| Método e Rota | Proteção | Função |
| --- | --- | --- |
| `POST /v1/auth/login` · `POST /v1/auth/logout` · `GET /v1/auth/me` | Sessão / CSRF | Autenticação e perfil atual |
| `GET /v1/profile/logo/status` · `GET /v1/profile/logo` | Auth (`401`) | Status e imagem da logo do usuário |
| `POST /v1/profile/logo` · `DELETE /v1/profile/logo` | Auth + CSRF (`403`) | Upload (PNG/JPEG/WebP até 2 MB → PNG RGB ≤ 800×320) e remoção |
| `GET /v1/profile/rt` · `PUT /v1/profile/rt` | Auth / CSRF | Leitura e gravação de `rt_nome` e `rt_registro` no PostgreSQL |
| `GET /v1/projects/tabelas-referencia` · `POST /v1/projects/sugerir-comodo` | Auth | Tabelas NBR 5410 e sugestão por cômodo |
| `GET /v1/projects/templates` | Auth (`401`) | Lista obras-modelo (`apto-2q`, `casa-3q`, `loja-comercial`) |
| `POST /v1/projects/from-template/{template_key}` | Auth + CSRF (`403`) | Cria projeto + circuitos em transação única (`selectinload`) |
| `GET/POST /v1/projects` · `GET/PUT/PATCH/DELETE /v1/projects/{id}` | Auth / CSRF | Gestão de projetos do usuário |
| `POST/PUT/DELETE /v1/projects/{id}/circuits[/{circuit_id}]` | Auth + CSRF | Gestão de circuitos da obra |
| `GET /v1/projects/{id}/calculate` | Auth | Retorno completo de dimensionamento, equilíbrio, QDC e materiais |
| `GET /v1/projects/{id}/pdf` · `POST /v1/projects/{id}/pdf` | Auth / CSRF | Geração do PDF com logo, RT (fallback do banco via `model_fields_set`), cliente, observações e `qdc_landscape` (`auto` / `always` / `never`) |

## 6. Funcionalidades Concluídas e Validadas (lint, tsc, pytest e build verdes)

* **Segurança e auditoria**: cookies de sessão + `csrf_token` / `X-CSRF-Token`, *rate limit* no Redis, `ALLOWED_ORIGINS` em HTTPS e auditoria JSON estruturada (`calceletrica.audit`) com `actor_email_hash` e mascaramento de segredos.
* **Motor NBR 5410**: cálculo de circuitos, condutor PE (Tabela 58 incluindo >35 mm²), proteção geral (DG, IDR, DPS, quadro DIN e reserva mínima item 6.5.4.7), cabo de entrada manual ou automático, equilíbrio R/S/T e lista de cabos por cor (+10% sobra técnica).
* **Relatório PDF + logo + RT sincronizado**: escape XML (simples e multilinhas), emblema vetorial padrão quando sem logo, logo personalizada em fundo branco, linha de assinatura RT, anexo automático em A4 paisagem a partir de 36 módulos DIN e migração assistida de RT legado do `localStorage`.
* **Obras-modelo (127/220 V)**: Apartamento 2 Quartos (`apto-2q`, 8 circuitos, bifásico), Casa Média 3 Quartos (`casa-3q`, 10 circuitos, trifásico) e Loja / Sala Comercial (`loja-comercial`, 8 circuitos, trifásico), com modal para renomear antes de abrir.
* **Interface padronizada**: Landing Page, Login/Cadastro, Dashboard (KPIs, busca, exclusão confirmada) e página da obra.
* **Backup unificado e restore validados**: `scripts/backup_db.sh` (`umask 077`, retenção padrão 14 dias via `BACKUP_RETENTION_DAYS`, agendado no `cron` às `03:00`) gera par `calceletrica_<STAMP>.dump` (`pg_dump --format=custom`, validado com `pg_restore --list`) + `logos_<STAMP>.tar.gz` (montagem `:ro` de `calc-eletrica_logos_data`, `--network none`, validado com `tar -tzf`) + arquivos `.sha256`. Último par validado em restore isolado (já contendo `rt_nome`/`rt_registro` e hash idêntico da logo): `calceletrica_20261220_005421.dump` e `logos_20261220_005421.tar.gz`.

## 7. Comandos Úteis

```bash
# Build e subida após alterações em código
docker compose build backend frontend && \
docker compose up -d --force-recreate backend frontend && \
docker compose restart nginx

# Executar suíte completa de testes (36 testes)
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v

# Checar sintaxe Python sem python3 no host
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -c \
  "import ast, pathlib; ast.parse(pathlib.Path('app/services/pdf_report.py').read_text(encoding='utf-8')); print('OK')"

# Executar backup unificado manualmente
./scripts/backup_db.sh && ls -lh backups/

# Conferir colunas RT e logs de auditoria
docker compose exec -T postgres psql -U calc_app_user -d calc_eletrica -c \
  "SELECT column_name, data_type FROM information_schema.columns WHERE table_name='users' AND column_name IN ('rt_nome','rt_registro');"
docker compose logs --tail=30 backend | grep -E "profile\.|project\."

```
