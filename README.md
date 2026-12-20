# CalcElétrica

CalcElétrica é uma aplicação web para dimensionamento elétrico residencial e comercial com referência à ABNT NBR 5410. O projeto combina API FastAPI, frontend Next.js e PostgreSQL, com geração de memorial/PDF, logos de usuário, obras-modelo e infraestrutura Docker com Nginx/HTTPS.

> Este README descreve a execução do repositório. A conformidade de um projeto elétrico real depende dos dados de entrada, das normas aplicáveis e da revisão por profissional habilitado.

## Funcionalidades

- Cadastro, login e sessões autenticadas com proteção CSRF.
- Gestão de obras e circuitos.
- Cálculos elétricos, proteção geral, condutores, queda de tensão e equilíbrio de fases.
- Obras-modelo para apartamento, casa e loja/sala comercial.
- Lista de materiais e diagrama esquemático do QDC.
- Exportação de relatório técnico em PDF.
- Logo e dados de responsável técnico por perfil.
- Rate limiting com Redis e auditoria estruturada.
- Backup combinado de PostgreSQL e logos.

## Arquitetura

| Camada | Tecnologia |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Backend | Python 3.12, FastAPI, SQLAlchemy async, Pydantic |
| Banco | PostgreSQL 16 |
| Cache / limite | Redis 7 |
| Proxy | Nginx 1.27 com TLS |
| PDF | ReportLab |
| Imagens | Pillow |
| Mobile | Capacitor 9 (base Android/iOS) |
| Infraestrutura | Docker Compose |

Estrutura resumida:

```text
calc-eletrica/
├── backend/app/       API, modelos, schemas e serviços
├── backend/tests/     testes pytest
├── frontend/src/      páginas e componentes Next.js
├── frontend/capacitor.config.ts  configuração Capacitor
├── infra/nginx/       configuração do proxy e TLS
├── scripts/           backup, restore e auditoria
├── backups/           artefatos de backup
├── docker-compose.yml
├── .env.example
└── briefing.md
```

## Requisitos

- Docker Engine e Docker Compose.
- Certificados TLS em `infra/certs/` para o Nginx usar os nomes configurados.
- Para desenvolvimento local sem Docker: Python 3.12+, Node.js 22+ e PostgreSQL/Redis acessíveis.
- A configuração padrão espera o domínio `app.exemplo.local` no Nginx. Ajuste `server_name`, certificados e hosts para outro ambiente.

## Configuração

1. Copie o exemplo de ambiente:

```bash
cp .env.example .env
```

2. Preencha todos os placeholders e gere uma chave forte:

```bash
openssl rand -hex 32
```

3. Confira a senha usada em:

- `POSTGRES_PASSWORD`;
- `DATABASE_URL`, com a mesma senha e o host `postgres`;
- `REDIS_PASSWORD`, exigida pelo comando Redis do Compose;
- `REDIS_URL`, com credencial compatível com a configuração do Redis.

O Compose referencia `REDIS_PASSWORD`, mas o `.env.example` atual não declara essa variável e usa `REDIS_URL` sem senha. Antes de subir, adicione `REDIS_PASSWORD` ao ambiente e alinhe `REDIS_URL` à mesma credencial. O `.env.example` também pode não conter todas as variáveis usadas em um ambiente real. Não versione `.env`, senhas, chaves privadas ou certificados.

Exemplo de URL Redis com autenticação (ajuste ao secret configurado):

```text
REDIS_URL=redis://:SUA_SENHA@redis:6379/0
```

A URL PostgreSQL deve manter o usuário, a senha e o banco coerentes com `POSTGRES_*`:

```text
DATABASE_URL=postgresql+asyncpg://calc_app_user:SUA_SENHA@postgres:5432/calc_eletrica
```

## Executar com Docker Compose

Certifique-se de que os certificados configurados em `infra/certs/` existem. Depois:

```bash
docker compose build
docker compose up -d
```

O projeto publicado expõe:

- HTTP: `http://localhost` e `http://app.exemplo.local` (redirecionamento HTTPS);
- HTTPS: `https://localhost`/`https://app.exemplo.local`, conforme certificados e configuração local;
- API pelo proxy: `/api/`;
- Health check backend pelo proxy: `/api/health`.

Os containers não publicados diretamente ao host podem ser acessados pelos nomes internos do Compose. Para desenvolvimento do frontend e backend fora do proxy, use a configuração específica desses projetos.

Consulte o estado dos serviços:

```bash
docker compose ps
docker compose logs -f backend frontend nginx
```

## Desenvolvimento local

### Backend

Na raiz do projeto:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install pytest pytest-asyncio httpx
pytest -v
```

Em execução via Docker, a suíte pode ser usada assim (a imagem de teste herda a imagem principal):

```bash
docker build -t calc-eletrica-backend:latest ./backend
docker build -t calc-eletrica-backend:test -f backend/Dockerfile.test backend
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v
```

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

Interface de desenvolvimento: `http://localhost:3000` por padrão.

O frontend da aplicação usa `/api` como base da API e espera o proxy de desenvolvimento ou produção.

### Mobile com Capacitor

O repositório possui a base Capacitor 9 em [frontend/capacitor.config.ts](frontend/capacitor.config.ts). Atualmente `server.url` aponta para `https://app.exemplo.local`; portanto, a configuração carrega a aplicação remota pelo servidor HTTPS, mantendo cookies de sessão e CSRF same-origin pelo Nginx.

Neste modo não há um bundle estático gerado pelo Next.js para empacotamento. Para adicionar plataformas e sincronizar a configuração instalada:

```bash
cd frontend
npx cap add android
npx cap sync android
npx cap open android
```

Substitua `android` por `ios` quando estiver em ambiente compatível. Ajuste `appId`, `appName` e `server.url` antes de publicar; para Android/iOS em produção, valide também certificados, hosts permitidos, cookies, WebView e a política de origem da aplicação.

## Testes e qualidade

Backend:

```bash
cd backend
pytest -v
```

Frontend:

```bash
cd frontend
npm run lint
npx tsc --noEmit --incremental false
npm run build
```

O workflow [.github/workflows/ci.yml](.github/workflows/ci.yml) executa lint, TypeScript, build, pytest e builds Docker em pushes e pull requests para `main`.

Nota: o lint frontend pode precisar de correções antes de o CI ficar verde. O build de produção e os testes backend devem ser validados novamente em cada alteração.

## Backup e restore

Gere um backup manual:

```bash
./scripts/backup_db.sh
ls -lh backups/
```

Os scripts disponíveis incluem backup, restore e auditoria de segurança. Revise as variáveis e o ambiente antes de executar qualquer restore, pois o restore pode substituir dados existentes.

## API

A API é montada sob `/api/v1` no backend e publicada pelo Nginx em `/api/`. Consulte os endpoints documentados no briefing ou a documentação OpenAPI quando habilitada pelo ambiente:

- FastAPI: `https://<host>/docs` em ambientes com documentação habilitada;
- Health pelo proxy: `https://<host>/api/health`;
- Swagger não é exposto quando `DEBUG=false` pela configuração atual.

## Segurança operacional

- Use secrets fortes e diferentes por ambiente.
- Não exponha o PostgreSQL ou Redis publicamente.
- Termine TLS no Nginx e mantenha certificados válidos.
- Configure `ALLOWED_ORIGINS` com origens HTTPS reais.
- Revise `TRUST_PROXY_HEADERS` atrás de proxies controlados.
- A rede interna do Compose não deve ser considerada um substituto para políticas de firewall e backup.
- Auditoria e mascaramento são controles técnicos adicionais, não garantia de conformidade.

## Referências do repositório

- [briefing.md](briefing.md): briefing técnico e operacional detalhado.
- [.env.example](.env.example): modelo das variáveis de ambiente.
- [docker-compose.yml](docker-compose.yml): composição dos serviços.
- [scripts/backup_db.sh](scripts/backup_db.sh): backup PostgreSQL e logos.
- [scripts/restore_db.sh](scripts/restore_db.sh): procedimento de restauração.
- [scripts/security_audit.sh](scripts/security_audit.sh): verificações de segurança.

## Licença

Nenhum arquivo de licença foi identificado no repositório. Defina uma licença antes de distribuir ou publicar o projeto publicamente.
