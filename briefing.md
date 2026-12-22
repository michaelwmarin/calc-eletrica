# CalcElétrica — Briefing Técnico e Operacional

> Atualizado em: 2026-12-21
>
> Licença: MIT

## 1. Visão Geral

**CalcElétrica** é uma plataforma web para eletricistas e projetistas realizarem dimensionamento elétrico conforme referência **ABNT NBR 5410** (cobre PVC 70 °C, método B1, queda de tensão terminal máxima de 4%), com geração de lista de materiais por cor, equilíbrio de fases, diagrama esquemático do QDC em trilho DIN e exportação de memorial técnico em PDF com identidade visual própria.

O repositório público está configurado com licença MIT. Identificadores de exemplo e configurações distribuídas são sanitizados. O briefing não registra segredos, credenciais, domínios internos ou dados pessoais.

## 2. Stack e Arquitetura

| Camada | Tecnologia | Observações |
| --- | --- | --- |
| Proxy / TLS | Nginx `1.27.5` (Alpine) | Terminação HTTPS, proxy `/api` → `backend` e repasse de IP |
| Backend | Python `3.12.16` (`python:3.12-slim`), FastAPI, SQLAlchemy async, Pydantic | ReportLab (PDF A4 retrato/paisagem) e Pillow (normalização de logo) |
| Frontend | Node `22` (`node:22-alpine`), Next.js, TypeScript, Tailwind CSS | Tema claro com tokens em `globals.css` (fundo `#F8FAFC`, cards brancos, azul `#2563EB`), ícones `lucide-react`, sem emojis, controles de 36 px |
| Mobile | Capacitor 9 | Base Android/iOS com configuração sanitizada de aplicativo e servidor |
| Banco | PostgreSQL (`calc_eletrica`, serviço `postgres`) | Credenciais gerenciadas por ambiente e não registradas neste documento |
| Cache / Limites | Redis (serviço `redis`) | *Rate limiting* com suporte a `fail_open` e `fail_closed` |
| Volumes | `calc-eletrica_logos_data` → `/app/data/logos` | `LOGOS_DIR=/app/data/logos`; imagens `user_<hash>.png` com permissão `600` |
| Testes | `pytest` via imagem `calc-eletrica-backend:test` | Suíte backend com **95 testes** |
| Qualidade | `scripts/check.sh` e GitHub Actions | `check.sh --fast` executa frontend + backend e omite o build Docker; sem `--fast`, inclui build Docker Compose. GitHub Actions executa ESLint, `tsc --noEmit`, build frontend, pytest e Docker build |

### Particularidades do Ambiente WSL

- `python3` **não** está instalado no host WSL — validações de sintaxe e `pytest` rodam dentro do container Docker (`docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test ...`).
- `node` está disponível no host WSL (usado para patches rápidos).
- Containers do Compose: `postgres`, `redis`, `backend`, `frontend` e `nginx`.
- Após alterações em código, o fluxo local registrado é `docker compose build backend frontend`, `docker compose up -d --force-recreate backend frontend` e `docker compose restart nginx`.
- Após edições diretas no GitHub, sincronizar o ambiente antes de trabalhar novamente com `git pull --rebase origin main`.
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
│   │   │   ├── profile.py               # Conta, senha e dados RT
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
│       ├── test_profile_user.py
│       ├── test_project_templates.py
│       └── test_security.py
├── frontend/src/
│   ├── app/
│   │   ├── page.tsx                     # Página inicial com quadro de cargas de exemplo
│   │   ├── login/                       # Login e cadastro
│   │   ├── dashboard/page.tsx           # Nova obra, lista de obras, obras-modelo e exclusão
│   │   ├── perfil/page.tsx              # Conta, senha, RT e identidade visual
│   │   ├── diagramas/page.tsx           # Catálogo técnico e impressão A4
│   │   └── projeto/[id]/                # Tela de dimensionamento e ações da obra
│   ├── components/
│   │   ├── AppHeader.tsx, Brand.tsx     # Cabeçalho e marca
│   │   ├── badges.tsx                   # Etiquetas de tipo, fase e DR
│   │   ├── ProjectReportActions.tsx     # Dados do memorial (cliente, RT, logo, orientação) e exportação
│   │   └── diagrams/                    # Motor SVG realista/esquemático dos QDCs
│   ├── lib/format.ts                    # Formatação numérica, rótulos e cores de fase
│   └── lib/api.ts                       # Wrapper fetch/upload/download com CSRF automático
└── scripts/
    └── backup_db.sh                     # Backup unificado PostgreSQL + logos_data + SHA-256

```

## 4. Banco de Dados (Tabelas Principais)

* **`users`**: `id`, `nome`, `email` (único), `password_hash`, `role`, `is_active`, `rt_nome` (`VARCHAR(120)`, nulo), `rt_registro` (`VARCHAR(60)`, nulo), `created_at`.
* Migração idempotente no startup via `ALTER TABLE users ADD COLUMN IF NOT EXISTS` em `backend/app/main.py`.


* **`users`** também tem `twofa_enabled` e `twofa_totp_secret_enc` (criptografado). Administrador é quem tem `role = 'admin'`.
* **`system_settings`**: linha única (`id = 1`) com SMTP, endereço público e 2FA. `smtp_password_enc` e `twofa_api_token_enc` são criptografados com chave derivada do `SECRET_KEY` (`backend/app/core/crypto.py`).
* **`projects`**: `id`, `user_id` (FK `CASCADE`), `nome_obra` (150), `tipo_local`, `sistema`, `tensao_nominal`, `distancia_entrada_m`, `cabo_entrada_mm2` (nulo), `created_at`.
* **`circuits`**: `id`, `project_id` (FK `CASCADE`), `comodo` (80), `nome` (120), `tipo`, `potencia_w`, `tensao_v`, `fator_potencia`, `distancia_m`, `polos`, `fct`, `fca`, `exige_dr`.

## 5. Rotas da API (prefixo `/api` no Nginx)

| Método e Rota | Proteção | Função |
| --- | --- | --- |
| `POST /v1/auth/register` · `POST /v1/auth/login` · `POST /v1/auth/logout` · `GET /v1/auth/me` | Sessão / CSRF | Cadastro, autenticação e perfil atual |
| `POST /v1/auth/forgot-password` · `POST /v1/auth/reset-password` | Origem + Redis | Pedido de link (resposta genérica) e troca de senha com token de uso único; o Redis guarda só o hash SHA-256 |
| `GET /v1/auth/capabilities` | Pública | Somente os booleanos `smtp_configured` e `twofa_enabled` |
| `POST /v1/auth/verify-2fa` | Origem + Redis | Conclui o login com o código de 6 dígitos (5 tentativas por desafio, 5 min) |
| `GET /v1/profile/2fa` · `POST /v1/profile/2fa/setup` · `/confirm` · `/disable` | Auth + CSRF | Ativação do 2FA pelo usuário; `403` quando desligado pelo administrador |
| `GET/PUT /v1/admin/settings` · `POST /v1/admin/settings/test-smtp` | Admin + CSRF | Configurações de SMTP e 2FA; segredos nunca são retornados |
| `GET /v1/admin/users?q=` · `DELETE /v1/admin/users/{id}` · `PATCH /v1/admin/users/{id}/status` · `POST /v1/admin/users/{id}/reset-password-link` · `/set-password` · `/reset-2fa` | Admin + CSRF | Gestão de contas; a própria conta só é alterada em Minha conta. A exclusão remove obras, circuitos, logo e sessões |
| `GET /v1/profile/logo/status` · `GET /v1/profile/logo` | Auth (`401`) | Status e imagem da logo do usuário |
| `POST /v1/profile/logo` · `DELETE /v1/profile/logo` | Auth + CSRF (`403`) | Upload (PNG/JPEG/WebP até 2 MB → PNG RGB ≤ 800×320) e remoção |
| `GET /v1/profile/rt` · `PUT /v1/profile/rt` | Auth / CSRF | Leitura e gravação de `rt_nome` e `rt_registro` no PostgreSQL |
| `PUT /v1/profile/me` | Auth + CSRF (`403`) | Atualiza o nome do usuário com limpeza de espaços, limites Pydantic e auditoria `profile.update` |
| `PUT /v1/profile/password` | Auth + CSRF (`403`) + Redis | Valida a senha atual, altera o hash Argon2id e registra auditoria `profile.password_change` sem registrar senhas |
| `GET /v1/projects/tabelas-referencia` · `POST /v1/projects/sugerir-comodo` | Auth | Tabelas NBR 5410 e sugestão por cômodo |
| `GET /v1/projects/templates` | Auth (`401`) | Lista obras-modelo (`apto-2q`, `casa-3q`, `loja-comercial`) |
| `POST /v1/projects/from-template/{template_key}` | Auth + CSRF (`403`) | Cria projeto + circuitos em transação única (`selectinload`) |
| `GET/POST /v1/projects` · `GET/PUT/PATCH/DELETE /v1/projects/{id}` | Auth / CSRF | Gestão de projetos do usuário |
| `POST/PUT/DELETE /v1/projects/{id}/circuits[/{circuit_id}]` | Auth + CSRF | Gestão de circuitos da obra |
| `GET /v1/projects/{id}/calculate` | Auth | Retorno completo de dimensionamento, equilíbrio, QDC e materiais |
| `GET /v1/projects/{id}/pdf` · `POST /v1/projects/{id}/pdf` | Auth / CSRF | Geração do PDF com logo, RT (fallback do banco via `model_fields_set`), cliente, observações e `qdc_landscape` (`auto` / `always` / `never`) |

## 6. Funcionalidades Concluídas e Validadas

* **Segurança e auditoria**: cookies de sessão + `csrf_token` / `X-CSRF-Token`, *rate limit* no Redis, `ALLOWED_ORIGINS` em HTTPS e auditoria JSON estruturada (`calceletrica.audit`) com `actor_email_hash` e mascaramento de segredos.
* **Motor NBR 5410**: cálculo de circuitos, queda de tensão com cobre a 70 °C (0,0206 Ω·mm²/m), condutor PE (Tabela 58 incluindo >35 mm²), proteção geral (DG, IDR, DPS, quadro DIN e reserva mínima item 6.5.4.7), cabo de entrada manual ou automático, equilíbrio R/S/T e lista de cabos por cor (+10% sobra técnica).
* **Memorial de cálculo em PDF (`memorial-<obra>.pdf`)**: seções numeradas, quadro de cargas com colunas numéricas à direita, escape XML (simples e multilinhas), emblema vetorial padrão quando sem logo, logo personalizada em fundo branco, linha de assinatura RT, anexo automático em A4 paisagem a partir de 36 módulos DIN e migração assistida de RT legado do `localStorage`.
* **Obras-modelo (127/220 V)**: Apartamento 2 Quartos (`apto-2q`, 8 circuitos, bifásico), Casa Média 3 Quartos (`casa-3q`, 10 circuitos, trifásico) e Loja / Sala Comercial (`loja-comercial`, 8 circuitos, trifásico), com modal para renomear antes de abrir.
* **Interface padronizada**: Landing Page, Login/Cadastro, Obras (tabela, busca, exclusão confirmada) e página da obra.
* **Minha Conta (`/perfil`)**: edição de nome, troca de senha com confirmação no cliente, consulta/edição de Responsável Técnico e gestão de logo da empresa. Os formulários usam `apiFetch`/`apiUpload`; os endpoints de conta são protegidos por sessão e CSRF, e a troca de senha usa Argon2id, validação da senha atual e limitação por Redis. O cabeçalho do Dashboard oferece o link "Minha Conta".
* **Esquemas e Diagramas de Quadros (`/diagramas`)**: catálogo autoral de 30 esquemas técnicos (`d01`–`d30`) com 5 itens em cada uma das seis categorias (Alimentação; Disjuntores e distribuição; DR; DPS; Subquadros; Reforma e ampliação), com referência ABNT NBR 5410 e impressão A4.
* **Motor SVG de QDC**: `QdcRealisticSvg.tsx`, `qdcPrimitives.tsx` e `qdcSpecs.ts` compõem uma montagem modular com alternância entre Montagem e Esquemático. O roteamento é ortogonal e organizado; esquemas com DR apresentam barramentos físicos separados `N Pré-DR` e `N Pós-DR`, além de barramentos `PE` e neutro próprios. O DPS é desenhado em derivação, e cada condutor do DR ocupa um polo próprio (`polosDr` em `QdcRealisticSvg.tsx`). A impressão da ficha técnica é preparada em página A4 única.
* **Correções React registradas**: os fluxos anteriores que acionavam `react-hooks/set-state-in-effect` foram corrigidos em `frontend/src/app/login/page.tsx`, `frontend/src/app/projeto/[id]/page.tsx` e `frontend/src/components/ProjectReportActions.tsx`, mantendo o estado derivado da URL ou o carregamento assíncrono nos caminhos correspondentes.
* **Pipeline**: `./scripts/check.sh` valida frontend (ESLint + TSC) e backend (pytest em imagem Docker); com `--fast`, pula o build Docker Compose. A suíte atual registrada no ambiente local possui **95 testes Pytest passando**, incluindo `test_profile_user.py`; GitHub Actions executa ESLint, `tsc --noEmit`, build frontend, pytest e Docker build dos serviços. A suíte/CI verde deve ser confirmada na execução do workflow ou no ambiente local correspondente.
* **Mobile**: base Capacitor 9 presente em `frontend/capacitor.config.ts`, com identificadores sanitizados de aplicativo e carregamento remoto HTTPS configurado por ambiente.
* **Backup unificado**: `scripts/backup_db.sh` (`umask 077`, retenção padrão por `BACKUP_RETENTION_DAYS`) gera dump PostgreSQL custom, valida catálogo com `pg_restore --list`, gera arquivo tar.gz do volume de logos em container `--network none`, valida o tar, cria hashes SHA-256 e aplica retenção.

## 7. Comandos Úteis

```bash
# Pipeline completo (frontend + backend + build Docker Compose)
./scripts/check.sh

# Pipeline rápido (frontend + backend, sem build Docker Compose)
./scripts/check.sh --fast

# Build e subida após alterações em código
docker compose build backend frontend
docker compose up -d --force-recreate backend frontend
docker compose restart nginx

# Executar suíte backend no container (WSL2 sem python3 no host)
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v

# Executar backup unificado manualmente
./scripts/backup_db.sh && ls -lh backups/
```

## 8. Roadmap / Pendências

- Confirmar status verde do pipeline local e do GitHub Actions em um run atualizado; o briefing não substitui a evidência do workflow.
- Provisionar e validar nativamente plataformas Android/iOS quando houver requisitos de publicação; atualmente há apenas a base/configuração Capacitor.
- Validar alinhação real de `REDIS_PASSWORD` e `REDIS_URL` no ambiente utilizado pelo Compose.
- Avaliar bundle estático/offline do Next.js antes de remover `server.url` do Capacitor; o modo atual depende do servidor HTTPS remoto.
- Manter revisão normativa elétrica por profissional habilitado; testes técnicos não garantem conformidade integral da aplicação ou de projetos reais.
- Confirmar licenças, certificados e domínios reais somente em ambientes privados/deploy, sem registrar esses dados no repositório sanitizado.

## 9. Convenções para Próximas Alterações

- Interface: usar os tokens e classes de `globals.css` (`panel`, `btn`, `control`, `data-table`, `badge`, `icon-box`). Largura máxima de 1400 px. Sombra leve só em cards e modais. Sem gradientes ou emojis. Ícones apenas de `lucide-react`. Âmbar apenas para alertas elétricos.
- Números em tabela: alinhados à direita, com `tabular-nums` e unidade no cabeçalho.
- Cores de fase (R, S, T) iguais na tela e no PDF: `FASE_COR` em `lib/format.ts` e constantes de `pdf_report.py`.
- Texto: "obra" em vez de "projeto", unidades com espaço ("63 A", "220 V"), mensagens curtas.

- Não commitar `.env`, chaves, certificados privados, credenciais, dumps com dados reais ou artefatos pessoais.
- Usar domínio de exemplo e appId sanitizado em documentação, exemplos e arquivos versionados.
- Não registrar no briefing dados pessoais, IPs privados, credenciais, domínios internos ou outros identificadores privados.
- Atualizar este briefing quando arquitetura, rotas, scripts ou estado de validação mudarem.
- Executar validações Python pelo container Docker quando o ambiente não tiver `python3` garantido no host.
- Após alterar código/container, validar com `./scripts/check.sh` quando aplicável e executar o ciclo de build/recreate/restart descrito na seção 7.
- Antes de novas alterações locais após edição no GitHub, usar `git pull --rebase origin main`.
- Antes de commit, revisar `git diff`, `git diff --check` e `git status`; não assumir CI verde sem evidência do workflow.
- Manter mudanças focadas e atualizar README, briefing e workflow juntos quando um requisito de operação mudar.
