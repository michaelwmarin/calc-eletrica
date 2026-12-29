# CalcElétrica — Briefing Técnico e Operacional

> Atualizado em: 2026-12-28
>
> Licença: MIT

## 1. Visão Geral

**CalcElétrica** é o módulo de instalações elétricas da suíte **CalcObra**: uma plataforma web para eletricistas e projetistas realizarem dimensionamento elétrico conforme referência **ABNT NBR 5410** (cobre PVC 70 °C, método B1, queda de tensão terminal máxima de 4%), com geração de lista de materiais por cor, equilíbrio de fases, diagrama esquemático do QDC em trilho DIN e exportação de memorial técnico em PDF com identidade visual própria. Administradores contam com um painel para configurar e-mail e verificação em duas etapas (2FA) e gerenciar contas.

O repositório está configurado com licença MIT. Identificadores de exemplo e configurações distribuídas são sanitizados. O briefing não registra segredos, credenciais, domínios internos ou dados pessoais.

## 2. Stack e Arquitetura

| Camada | Tecnologia | Observações |
| --- | --- | --- |
| Proxy / TLS | Nginx `1.27.5` (Alpine) | Terminação HTTPS, proxy `/api` → `backend`, repasse de IP, limites por IP, e tokens de redefinição e buscas omitidos dos logs |
| Backend | Python `3.12.16` (`python:3.12-slim`), FastAPI, SQLAlchemy async, Alembic, Pydantic | ReportLab (PDF A4 retrato/paisagem) e Pillow (normalização de logo); `cryptography` (segredos em repouso), `pyotp` e `segno` (TOTP e QR Code), `httpx` (API externa de 2FA) |
| Frontend | Node `22` (`node:22-alpine`), Next.js, TypeScript, Tailwind CSS | Tema claro com tokens em `globals.css` (fundo `#F8FAFC`, cards brancos, azul `#2563EB`), ícones `lucide-react`, sem emojis, controles de 36 px |
| Mobile | Capacitor 9 | Base Android/iOS com configuração sanitizada de aplicativo e servidor |
| Banco | PostgreSQL (`calc_eletrica`, serviço `postgres`) | Credenciais gerenciadas por ambiente e não registradas neste documento |
| Sessões / Limites | Redis (serviço `redis`) | Sessões, tokens de redefinição, desafios de 2FA e *rate limiting* com suporte a `fail_open` e `fail_closed` |
| Rede | `internal_net` sem saída para a internet | SMTP e API externa de 2FA exigem `COMPOSE_FILE=docker-compose.yml:docker-compose.smtp.yml` no `.env` |
| Volumes | `calc-eletrica_logos_data` → `/app/data/logos` | `LOGOS_DIR=/app/data/logos`; imagens `user_<hash>.png` com permissão `600` |
| Testes | `pytest` via imagem `calc-eletrica-backend:test` | Suíte backend com **251 testes**, 19 deles com PostgreSQL descartável (`TEST_POSTGRES_URL`) |
| Testes de interface | Playwright via `scripts/check-e2e.sh` | **18 execuções** (celular e desktop), em ambiente sem rede, com `BASE_PATH=/eletrica` |
| Qualidade | `scripts/check.sh` e GitHub Actions | `check.sh --fast` executa frontend + backend e omite o build Docker; sem `--fast`, inclui build Docker Compose. GitHub Actions executa ESLint, `tsc --noEmit`, build frontend, `ruff`, pytest com PostgreSQL e Docker build |

### Particularidades do Ambiente

- `pytest`, ESLint e TypeScript rodam em containers Docker; não é preciso ter as dependências do projeto no host.
- A imagem `calc-eletrica-backend:test` herda a `calc-eletrica-backend:latest` e **não** é refeita pelo `check.sh`. Reconstrua-a sempre que `backend/requirements.txt` ou `requirements-dev.txt` mudar (seção 7).
- Containers do Compose: `postgres`, `redis`, `backend`, `frontend` e `nginx`.
- Após alterações em código, o fluxo local registrado é `docker compose build backend frontend`, `./scripts/migrate_db.sh`, `docker compose up -d --force-recreate backend frontend` e `docker compose restart nginx`.
- Após edições diretas no GitHub, sincronizar o ambiente antes de trabalhar novamente com `git pull --rebase origin main`.
- Variáveis sensíveis ficam apenas em `.env` (não versionar nem exibir valores em logs ou comandos).
- O `SECRET_KEY` também protege os segredos do painel e do 2FA. Se for trocado, SMTP, API externa e aplicativos autenticadores precisam ser cadastrados de novo.

## 3. Estrutura Principal

```text
calc-eletrica/
├── .github/workflows/                   # ci.yml (verificações), e2e.yml (interface) e docker-publish.yml (imagens no GHCR)
├── setup.sh                             # Instalação em um comando (.env, certificado, containers e admin inicial); --pull usa o GHCR
├── docker-compose.yml                   # Os 5 serviços
├── docker-compose.ghcr.yml              # Opcional: imagens prontas do GHCR no lugar do build local
├── docker-compose.smtp.yml              # Opcional: saída de rede do backend para SMTP e API de 2FA
├── docker-compose.hub.yml               # Opcional: uso atrás de um proxy central, sem o Nginx do projeto
├── backend/
│   ├── app/
│   │   ├── main.py                      # Lifespan (confere a revisão do banco) e registro de routers
│   │   ├── core/
│   │   │   ├── config.py                # Variáveis de ambiente e validações de produção
│   │   │   ├── crypto.py                # Criptografia em repouso (chave derivada do SECRET_KEY)
│   │   │   ├── security.py              # Argon2id, cookies, CSRF e tokens de redefinição
│   │   │   ├── origin.py                # Validação de origem e endereço público dos links
│   │   │   ├── rate_limit.py            # Limites por IP e por conta no Redis
│   │   │   ├── audit.py                 # Auditoria JSON com mascaramento
│   │   │   ├── audit_store.py           # Auditoria no banco: fila, limites e limpeza de 90 dias
│   │   │   ├── legal.py                 # Regras e versão padrão dos dados legais
│   │   │   ├── logs.py                  # Formato único dos logs, sem credenciais nem e-mails
│   │   │   ├── migrations.py            # Situação do banco, adoção de bancos antigos e verificação no startup
│   │   │   └── database.py              # Conexão assíncrona com o PostgreSQL
│   │   ├── models/
│   │   │   ├── user.py                  # users (+ RT e 2FA)
│   │   │   ├── project.py               # projects e circuits
│   │   │   ├── system_settings.py       # Linha única com SMTP, endereço público, 2FA e cadastro público
│   │   │   ├── legal_settings.py        # Linha única com responsável, contato e textos legais
│   │   │   └── audit_event.py           # audit_events
│   │   ├── schemas/                     # audit.py, auth.py, electrical.py, legal.py e system_settings.py
│   │   ├── api/
│   │   │   ├── deps.py                  # Sessão, CSRF, origem e require_admin
│   │   │   ├── docs.py                  # /docs, somente com ENABLE_API_DOCS=true
│   │   │   └── v1/
│   │   │       ├── auth.py              # Cadastro, login, 2FA no login, redefinição e capabilities
│   │   │       ├── twofa.py             # Ativação do 2FA pelo usuário
│   │   │       ├── admin.py             # Configurações do sistema e gestão de usuários
│   │   │       ├── audit_events.py      # Consulta da auditoria
│   │   │       ├── legal.py             # Dados legais públicos
│   │   │       ├── logo.py              # Status, upload, leitura e remoção de logo
│   │   │       ├── profile.py           # Conta, senha e dados RT
│   │   │       └── projects.py          # CRUD, cálculo, templates e exportação PDF
│   │   ├── services/
│   │   │   ├── accounts.py              # Criação de contas (cadastro e painel)
│   │   │   ├── legal.py, legal_preset.py # Dados legais em vigor e modelo open source
│   │   │   ├── nbr5410.py               # Motor de cálculo (Tabela 58, equilíbrio, proteção geral)
│   │   │   ├── logo_storage.py          # Validação/normalização Pillow (máx. 2 MB, PNG RGB)
│   │   │   ├── pdf_report.py            # ReportLab BaseDocTemplate (retrato + anexo QDC paisagem)
│   │   │   ├── project_templates.py     # 3 obras-modelo (apto-2q, casa-3q, loja-comercial)
│   │   │   ├── system_settings.py       # Leitura das configurações: painel, depois .env
│   │   │   ├── mailer.py                # Envio SMTP e mensagens de erro legíveis
│   │   │   ├── password_reset.py        # Tokens e links de redefinição
│   │   │   └── twofa.py                 # TOTP, códigos por e-mail/API e desafios de login
│   │   ├── cli/reset_password.py        # Usado por scripts/reset_password.sh
│   │   ├── cli/create_admin.py          # Admin inicial idempotente, usado por setup.sh
│   │   └── cli/migrate.py               # Situação e adoção do banco, usado por setup.sh e migrate_db.sh
│   ├── alembic.ini, alembic/            # Migrações do banco; versions/0001 a 0004; a 0001_baseline não deve ser alterada
│   └── tests/                           # 18 arquivos de teste pytest
├── frontend/src/
│   ├── app/
│   │   ├── page.tsx                     # Página inicial com quadro de cargas de exemplo
│   │   ├── login/                       # Login e etapa do código 2FA
│   │   ├── cadastro/                    # Cadastro público, com aceite dos termos
│   │   ├── privacidade/, termos/        # Textos legais padrão
│   │   ├── esqueci-senha/               # Pedido de link, ou aviso quando não há SMTP
│   │   ├── redefinir-senha/             # Nova senha a partir do link
│   │   ├── dashboard/page.tsx           # Nova obra, lista de obras, obras-modelo e exclusão
│   │   ├── perfil/page.tsx              # Conta, senha, RT, identidade visual e 2FA
│   │   ├── admin/configuracoes/         # Abas E-mail (SMTP), 2FA, Usuários, Privacidade e Auditoria
│   │   ├── diagramas/page.tsx           # Catálogo técnico e impressão A4
│   │   └── projeto/[id]/                # Tela de dimensionamento e ações da obra
│   ├── components/
│   │   ├── AppHeader.tsx, Brand.tsx     # Cabeçalho (com item de administrador) e marca
│   │   ├── AuthCard.tsx, CodeField.tsx  # Card das telas de acesso e campo do código
│   │   ├── SiteFooter.tsx, legal/       # Rodapé de todas as telas e páginas legais
│   │   ├── PanelHead.tsx, badges.tsx    # Título de seção e etiquetas de tipo, fase e DR
│   │   ├── TwoFactorSection.tsx         # Ativação do 2FA em Minha conta
│   │   ├── PhaseBalanceBar.tsx          # Distribuição de carga por fase
│   │   ├── ProjectReportActions.tsx     # Dados do memorial (cliente, RT, logo, orientação) e exportação
│   │   ├── QdcDiagramSvg.tsx            # Diagrama do quadro da obra
│   │   └── diagrams/                    # Motor SVG realista/esquemático dos QDCs
│   ├── data/diagrams.ts                 # Catálogo dos 30 esquemas
│   ├── lib/api.ts                       # Wrapper fetch/upload/download com CSRF automático
│   ├── lib/capabilities.ts              # Recursos ativos (SMTP, 2FA e cadastro) e dados do rodapé
│   └── lib/format.ts                    # Formatação numérica, rótulos e cores de fase
├── e2e/                                 # Playwright: configuração, contas de teste e cenários
├── docs/PADRAO_PRIVACIDADE.md           # Dados guardados, prazos e regras dos textos legais
├── infra/
│   ├── nginx/default.conf               # Proxy, TLS, cabeçalhos de segurança e limites
│   └── scripts/                         # enable-ssl.sh e renew-ssl.sh (Let's Encrypt)
└── scripts/
    ├── migrate_db.sh                    # Backup, adoção de bancos antigos e alembic upgrade head
    ├── backup_db.sh                     # Backup unificado PostgreSQL + logos_data + SHA-256
    ├── restore_db.sh                    # Restauração do banco (não inclui as logos)
    ├── reset_password.sh                # Link, nova senha ou remoção do 2FA pelo terminal
    ├── check.sh                         # ESLint, TypeScript, ruff, pytest e build
    ├── check-e2e.sh                     # Testes de interface em ambiente descartável
    └── security_audit.sh                # gitleaks, pip-audit, npm audit e pytest
```

`models/subscription.py`, `core/audit_log.py`, `services/bom_generator.py`, `services/pdf_exporter.py` e `services/upload_guard.py` são marcadores sem implementação e não são importados.

## 4. Banco de Dados (Tabelas Principais)

* **`users`**: `id`, `nome`, `email` (único), `password_hash`, `role`, `is_active`, `rt_nome` (`VARCHAR(120)`, nulo), `rt_registro` (`VARCHAR(60)`, nulo), `twofa_enabled`, `twofa_totp_secret_enc` (criptografado, nulo), `terms_accepted_at` e `terms_version` (nulos fora do cadastro público), `created_at`. Administrador é quem tem `role = 'admin'`; o e-mail não concede acesso.
* **`alembic_version`**: revisão do esquema. As mudanças são feitas somente por migrações em `backend/alembic/versions/`; o startup não altera o banco e recusa iniciar com migrações pendentes. Bancos anteriores ao Alembic são adotados por `scripts/migrate_db.sh`, que faz backup e só registra a `0001_baseline` se o esquema for igual a ela.
* **`system_settings`**: linha única (`id = 1`) com SMTP, endereço público, 2FA e `public_registration_enabled` (nulo: vale `ALLOW_PUBLIC_REGISTRATION`). `smtp_password_enc` e `twofa_api_token_enc` são criptografados com chave derivada do `SECRET_KEY` (`backend/app/core/crypto.py`).
* **`legal_settings`**: linha única (`id = 1`) com `operator_name`, `contact_email`, `contact_url`, `document`, `version`, `terms_body`, `privacy_body`, `updated_at` e `updated_by_user_id`. Campo nulo usa `LEGAL_*` ou o texto padrão.
* **`audit_events`**: `id`, `created_at`, `event_type`, `outcome`, `actor_user_id` (FK `SET NULL`), `actor_label` (e-mail mascarado), `ip_address`, `resource_type`, `resource_id`, `resource_label`, `details` (JSON). Índices por data, por tipo e data e por autor e data. Retenção de 90 dias, em lotes de 1.000.
* **`projects`**: `id`, `user_id` (FK `CASCADE`), `nome_obra` (150), `tipo_local`, `sistema`, `tensao_nominal`, `distancia_entrada_m`, `cabo_entrada_mm2` (nulo), `created_at`.
* **`circuits`**: `id`, `project_id` (FK `CASCADE`), `comodo` (80), `nome` (120), `tipo`, `potencia_w`, `tensao_v`, `fator_potencia`, `distancia_m`, `polos`, `fct`, `fca`, `exige_dr`.

## 5. Rotas da API (prefixo `/api` no Nginx)

| Método e Rota | Proteção | Função |
| --- | --- | --- |
| `POST /v1/auth/register` · `POST /v1/auth/login` · `POST /v1/auth/logout` · `GET /v1/auth/me` | Sessão / CSRF | Cadastro (`403` se fechado; exige `accepted_terms: true`), autenticação e perfil atual. Com 2FA ativo, o login devolve `requires_2fa` e `challenge_token` em vez da sessão |
| `POST /v1/auth/forgot-password` · `POST /v1/auth/reset-password` | Origem + Redis | Pedido de link (resposta genérica; `503` sem SMTP) e troca de senha com token de uso único; o Redis guarda só o hash SHA-256 |
| `GET /v1/auth/capabilities` | Pública | Booleanos `smtp_configured`, `twofa_enabled` e `public_registration_enabled`, e os dados do rodapé em `legal` |
| `GET /v1/legal` | Pública | Dados legais em vigor e textos próprios; `null` indica o texto padrão |
| `POST /v1/auth/verify-2fa` | Origem + Redis | Conclui o login com o código de 6 dígitos (5 tentativas por desafio, 5 min) |
| `GET /v1/profile/2fa` · `POST /v1/profile/2fa/setup` · `/confirm` · `/disable` | Auth + CSRF | Ativação do 2FA pelo usuário; `403` quando desligado pelo administrador |
| `GET/PUT /v1/admin/settings` · `POST /v1/admin/settings/test-smtp` | Admin + CSRF | Configurações de SMTP, 2FA e cadastro público; segredos nunca são retornados |
| `GET/PUT /v1/admin/settings/legal` | Admin + CSRF | Responsável, contato, versão e textos legais |
| `POST /v1/admin/audit-events/search` | Admin + CSRF | Auditoria filtrada e paginada. O termo vai no corpo, para não aparecer em logs de acesso |
| `GET /v1/admin/stats` | Admin | Totais de usuários e obras |
| `GET/POST /v1/admin/users` · `POST /v1/admin/users/search` · `DELETE /v1/admin/users/{id}` · `PATCH /v1/admin/users/{id}/status` · `POST /v1/admin/users/{id}/reset-password-link` · `/set-password` · `/reset-2fa` | Admin + CSRF | Criação, busca e gestão de contas; a própria conta só é alterada em Minha conta. A exclusão remove obras, circuitos, logo e sessões |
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

* **Segurança e auditoria**: cookies de sessão + `csrf_token` / `X-CSRF-Token`, *rate limit* no Redis, `CORS_ORIGINS` em HTTPS (nome antigo: `ALLOWED_ORIGINS`) e auditoria JSON estruturada (`calceletrica.audit`) com `actor_email_hash` e mascaramento de segredos.
* **Recuperação de senha**: link de uso único enviado por SMTP, com validade definida em `RESET_TOKEN_EXPIRE_MINUTES` (padrão de 30 min). Um novo pedido invalida o anterior, e a redefinição encerra as sessões abertas. O link usa o endereço público do painel ou `PUBLIC_APP_URL` (nome antigo: `APP_PUBLIC_URL`); sem eles, ou com o padrão `https://localhost`, usa o Host da requisição, que pode ser forjado.
* **2FA**: desligado por padrão e ativado pelo administrador. Provedores: aplicativo TOTP, e-mail ou API externa (`POST` HTTPS com `Bearer`). Códigos valem uma vez, com 5 tentativas por desafio e limite por conta. Se o envio falhar, o login é recusado; a saída de emergência é `./scripts/reset_password.sh <email> --desativar-2fa`.
* **Cadastro controlado**: fechado por padrão (`ALLOW_PUBLIC_REGISTRATION=false`). O painel prevalece sobre o `.env`, e o administrador cria contas mesmo com o cadastro fechado.
* **Privacidade e termos**: `/privacidade`, `/termos`, rodapé em todas as telas e aceite com data e versão. `LEGAL_*` no `.env`, com prioridade do painel campo a campo; o link de contato só existe no painel. Ao mudar um dado guardado, siga `docs/PADRAO_PRIVACIDADE.md`.
* **Auditoria no banco**: `log_audit_event` grava no log e enfileira para `audit_events`, sem atrasar a requisição. Falhas repetidas da mesma origem viram um resumo no banco.
* **Logs**: `hide_parameters` no SQLAlchemy, consultas removidas do log de acesso e e-mails omitidos. `AUDIT_LOG_FILE` sem permissão de escrita gera um aviso, sem afetar o login.
* **Documentação da API**: `/api/docs` somente com `ENABLE_API_DOCS=true`, independente do `DEBUG`. A CSP só muda nesse endereço e com a opção ligada.
* **Painel do administrador (`/admin/configuracoes`)**: abas E-mail (SMTP), 2FA, Usuários, Privacidade e Auditoria. O SMTP do painel tem prioridade sobre o `.env`. Em Usuários: cadastro público, criação de contas, busca, link de redefinição, nova senha, remoção do 2FA, ativação, desativação e exclusão definitiva. O administrador não aplica essas ações à própria conta.
* **Motor NBR 5410**: cálculo de circuitos, queda de tensão com cobre a 70 °C (0,0206 Ω·mm²/m), condutor PE (Tabela 58 incluindo >35 mm²), proteção geral (DG, IDR, DPS, quadro DIN e reserva mínima item 6.5.4.7), cabo de entrada manual ou automático, equilíbrio R/S/T e lista de cabos por cor (+10% sobra técnica).
* **Memorial de cálculo em PDF (`memorial-<obra>.pdf`)**: seções numeradas, quadro de cargas com colunas numéricas à direita, escape XML (simples e multilinhas), emblema vetorial padrão quando sem logo, logo personalizada em fundo branco, linha de assinatura RT, anexo automático em A4 paisagem a partir de 36 módulos DIN e migração assistida de RT legado do `localStorage`.
* **Obras-modelo (127/220 V)**: Apartamento 2 Quartos (`apto-2q`, 8 circuitos, bifásico), Casa Média 3 Quartos (`casa-3q`, 10 circuitos, trifásico) e Loja / Sala Comercial (`loja-comercial`, 8 circuitos, trifásico), com modal para renomear antes de abrir.
* **Interface padronizada**: Landing Page, telas de acesso (login, cadastro, recuperação de senha e 2FA), Obras (tabela, busca, exclusão confirmada) e página da obra.
* **Minha Conta (`/perfil`)**: edição de nome, troca de senha com confirmação no cliente, consulta/edição de Responsável Técnico gestão de logo da empresa e, quando habilitado, ativação do 2FA. Os formulários usam `apiFetch`/`apiUpload`; os endpoints de conta são protegidos por sessão e CSRF, e a troca de senha usa Argon2id, validação da senha atual e limitação por Redis. O cabeçalho oferece o link "Minha conta".
* **Esquemas e Diagramas de Quadros (`/diagramas`)**: catálogo autoral de 30 esquemas técnicos (`d01`–`d30`) com 5 itens em cada uma das seis categorias (Alimentação; Disjuntores e distribuição; DR; DPS; Subquadros; Reforma e ampliação), com referência ABNT NBR 5410 e impressão A4.
* **Motor SVG de QDC**: `QdcRealisticSvg.tsx`, `qdcPrimitives.tsx` e `qdcSpecs.ts` compõem uma montagem modular com alternância entre Montagem e Esquemático. O roteamento é ortogonal e organizado; esquemas com DR apresentam barramentos físicos separados `N Pré-DR` e `N Pós-DR`, além de barramentos `PE` e neutro próprios. O DPS é desenhado em derivação, e cada condutor do DR ocupa um polo próprio (`polosDr` em `QdcRealisticSvg.tsx`). A impressão da ficha técnica é preparada em página A4 única.
* **Correções React registradas**: os fluxos anteriores que acionavam `react-hooks/set-state-in-effect` foram corrigidos em `frontend/src/app/login/page.tsx`, `frontend/src/app/projeto/[id]/page.tsx` e `frontend/src/components/ProjectReportActions.tsx`, mantendo o estado derivado da URL ou o carregamento assíncrono nos caminhos correspondentes.
* **Pipeline**: `./scripts/check.sh` valida frontend (ESLint + TSC) e backend (`ruff` e pytest em imagem Docker); com `--fast`, pula o build Docker Compose. A suíte do backend tem **251 testes** `pytest`; GitHub Actions executa ESLint, `tsc --noEmit`, build frontend, `ruff`, pytest com PostgreSQL e, em pull requests, Docker build dos serviços e os testes de interface. A suíte/CI verde deve ser confirmada na execução do workflow ou no ambiente local correspondente.
* **Publicação de imagens**: `.github/workflows/docker-publish.yml` publica `ghcr.io/michaelwmarin/calc-eletrica-backend` e `-frontend` (manifesto com `amd64` e `arm64`, cada um em um runner nativo) em push na `main` (`latest`), tags `v*` (versão semântica) e execução manual, sempre com `sha-<commit>`. Só publica se o `ci.yml` passar e as duas arquiteturas estiverem prontas. `./setup.sh --pull` baixa essas imagens e grava `docker-compose.ghcr.yml` em `COMPOSE_FILE` no `.env`; `./setup.sh` sem a opção volta ao build local.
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
./scripts/migrate_db.sh
docker compose up -d --force-recreate backend frontend
docker compose restart nginx

# Criar uma migração depois de mudar os modelos (sem Docker, em backend/; revisar o arquivo gerado)
alembic revision --autogenerate -m "descrição"

# Atualizar uma instalação com imagens prontas (./setup.sh --pull)
git pull
docker compose pull
./scripts/migrate_db.sh
docker compose up -d
docker compose restart nginx

# Refazer a imagem de teste (após mudar backend/requirements.txt ou requirements-dev.txt)
docker compose build backend
docker build -t calc-eletrica-backend:test -f backend/Dockerfile.test backend

# Testes de interface, em ambiente descartável
./scripts/check-e2e.sh

# Executar suíte backend no container
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v

# Executar backup unificado manualmente
./scripts/backup_db.sh && ls -lh backups/

# Atender um usuário sem acesso, pelo terminal
./scripts/reset_password.sh <email> https://endereco-do-sistema   # link temporário
./scripts/reset_password.sh <email> --senha                       # nova senha
./scripts/reset_password.sh <email> --desativar-2fa               # remove o 2FA
```

## 8. Roadmap / Pendências

- Confirmar status verde do pipeline local e do GitHub Actions em um run atualizado; o briefing não substitui a evidência do workflow.
- Provisionar e validar nativamente plataformas Android/iOS quando houver requisitos de publicação; atualmente há apenas a base/configuração Capacitor.
- Validar o envio por um provedor SMTP real com TLS e por uma API externa de 2FA real; até aqui foram usados um servidor de e-mail de teste e uma API simulada.
- Adicionar as capturas de tela em `docs/screenshots/` (`home.png`, `obra.png` e `diagramas.png`) e liberar a tabela comentada no `README.md`.
- Incluir as logos na restauração: `restore_db.sh` recupera só o banco.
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
- Executar validações Python pelo container Docker.
- Todo modelo novo precisa ser importado em `backend/alembic/env.py` e em `main.py`, com uma migração própria.
- Rotas administrativas usam `require_admin`; alterações exigem `enforce_csrf` e evento de auditoria. Segredos são gravados com `encrypt_secret` e nunca retornados pela API.
- Após alterar código/container, validar com `./scripts/check.sh` quando aplicável e executar o ciclo de build/recreate/restart descrito na seção 7.
- Antes de novas alterações locais após edição no GitHub, usar `git pull --rebase origin main`.
- Antes de commit, revisar `git diff`, `git diff --check` e `git status`; não assumir CI verde sem evidência do workflow.
- Manter mudanças focadas e atualizar README, briefing e workflow juntos quando um requisito de operação mudar.
