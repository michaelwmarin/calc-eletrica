# CalcElétrica

Aplicação web para dimensionamento de instalações elétricas residenciais e comerciais, com referência à ABNT NBR 5410. A partir das cargas da obra, calcula circuitos, condutores, proteções e queda de tensão, monta o quadro de distribuição e gera o memorial de cálculo em PDF.

> O CalcElétrica é uma ferramenta de apoio. A conformidade de uma instalação real depende dos dados informados, das normas aplicáveis e da revisão por profissional habilitado.

## Capturas de tela

![Página inicial](docs/screenshots/home.png) 
![Dimensionamento da obra](docs/screenshots/obra.png) 
![Dimensionamento da obra](docs/screenshots/obra2.png) 
![Dimensionamento da obra](docs/screenshots/obra3.png) 
![Diagramas de ligação](docs/screenshots/diagramas.png) 
![Diagramas de ligação](docs/screenshots/diagramas2.png)

## Instalação

| Opção | Indicada para |
| --- | --- |
| [1. Docker com imagens prontas](#opção-1-docker-com-imagens-prontas-recomendado) (recomendado) | Usar o sistema sem compilar nada |
| [2. Docker com build local](#opção-2-docker-com-build-local) | Desenvolver ou alterar o código |
| [3. Sem Docker](#opção-3-sem-docker) | Servidores onde não é possível usar Docker |

As opções com Docker requerem Linux com `openssl`, Docker Engine, Docker Compose v2 e as portas 80 e 443 livres. As imagens prontas exigem o Compose 2.24 ou mais recente e um servidor `amd64` (x86-64). Em ARM, use o build local.

Em todas elas, comece baixando o repositório:

```bash
git clone https://github.com/michaelwmarin/calc-eletrica.git
cd calc-eletrica
```

### Opção 1: Docker com imagens prontas (recomendado)

```bash
./setup.sh --pull
```

O `setup.sh`:

1. cria o `.env` com segredos aleatórios fortes e permissão `600`;
2. gera um certificado TLS autoassinado em `infra/certs/`;
3. baixa as imagens do GitHub Container Registry (GHCR), grava essa escolha em `COMPOSE_FILE` no `.env` e sobe os 5 containers: Nginx, frontend, backend, PostgreSQL e Redis;
4. cria a conta administradora `admin@calceletrica.com`, se o banco ainda não tiver nenhuma, e mostra a senha no terminal.

Depois, siga os [primeiros passos](#primeiros-passos).

Se o `.env` e os certificados já existirem, também é possível subir sem o script:

```bash
docker compose -f docker-compose.yml -f docker-compose.ghcr.yml up -d
```

Nesse caso, a conta administradora não é criada automaticamente: depois de subir, execute `docker compose exec backend python -m app.cli.create_admin`. Repita também os dois `-f` nos demais comandos ou adicione ao `.env`:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.ghcr.yml
```

Para atualizar o sistema:

```bash
git pull
docker compose pull && docker compose up -d
docker compose restart nginx
```

O `git pull` atualiza os arquivos do Compose e do Nginx. O `restart` faz o Nginx encontrar os containers recriados.

> Se o download falhar com `denied` ou `unauthorized`, as imagens ainda não estão públicas. Entre com `docker login ghcr.io`, usando um token do GitHub com a permissão `read:packages`, ou use a opção 2.

### Opção 2: Docker com build local

```bash
./setup.sh
```

O script faz a mesma preparação da opção 1, mas constrói as imagens a partir do código. Depois de alterar o código ou baixar uma nova versão, reconstrua:

```bash
docker compose up -d --build
docker compose restart nginx
```

Para trocar de opção, execute `./setup.sh --pull` ou `./setup.sh`. Os dados são mantidos.

### Opção 3: Sem Docker

Requisitos: Python 3.12 ou mais recente, Node.js 22 ou mais recente, PostgreSQL 16, Redis 7, `openssl` e um proxy reverso com HTTPS, como Caddy ou Nginx. Os comandos abaixo consideram Linux e PostgreSQL e Redis no mesmo servidor.

**1. Variáveis de ambiente.** Na raiz do repositório, crie `backend/.env` com segredos aleatórios:

```bash
PG_PASS="$(openssl rand -hex 24)"
REDIS_PASS="$(openssl rand -hex 24)"
(umask 077; cat > backend/.env <<EOF
APP_ENV=production
SECRET_KEY=$(openssl rand -hex 32)
PAYMENT_WEBHOOK_SECRET=$(openssl rand -hex 32)
DATABASE_URL=postgresql+asyncpg://calc_app_user:${PG_PASS}@127.0.0.1:5432/calc_eletrica
REDIS_URL=redis://:${REDIS_PASS}@127.0.0.1:6379/0
LOGOS_DIR=$(pwd)/backend/data/logos
EOF
)
```

| Variável | Uso |
| --- | --- |
| `SECRET_KEY` | Criptografa os segredos do painel e do 2FA. Mínimo de 32 caracteres |
| `PAYMENT_WEBHOOK_SECRET` | Obrigatória para o backend iniciar. Mínimo de 16 caracteres |
| `DATABASE_URL` | Conexão com o PostgreSQL |
| `REDIS_URL` | Conexão com o Redis. A senha é obrigatória em produção |
| `LOGOS_DIR` | Pasta das logos, com permissão de escrita para o usuário do backend |

As demais variáveis, como SMTP e limites de requisições, estão no [.env.example](.env.example) e são opcionais.

**2. PostgreSQL e Redis.** No mesmo terminal, crie o usuário e o banco:

```bash
sudo -u postgres psql \
  -c "CREATE ROLE calc_app_user LOGIN PASSWORD '${PG_PASS}'" \
  -c "CREATE DATABASE calc_eletrica OWNER calc_app_user"
```

No arquivo de configuração do Redis, geralmente `/etc/redis/redis.conf`, defina `requirepass` com a senha que está em `REDIS_URL` e reinicie o serviço.

**3. Backend.** As tabelas são criadas na primeira execução:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
set -a; . ./.env; set +a
uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-server-header
```

O `set -a` exporta as variáveis. Ele é necessário porque parte delas não é lida diretamente do arquivo.

**4. Frontend.** Em outro terminal, a partir da raiz do repositório:

```bash
cd frontend
npm ci
npm run build && npm start -- -H 127.0.0.1
```

**5. Proxy reverso.** É recomendado em qualquer instalação de produção e, aqui, necessário para usar o sistema: o navegador chama a API em `/api`, no mesmo endereço da interface, e o login exige HTTPS. Exemplo de `Caddyfile`, com certificado emitido automaticamente:

```caddyfile
calc.exemplo.com.br {
	request_body {
		max_size 3MB
	}
	handle_path /api/* {
		reverse_proxy 127.0.0.1:8000 {
			header_up X-Real-IP {remote_host}
		}
	}
	handle {
		reverse_proxy 127.0.0.1:3000
	}
}
```

Mantenha o `X-Real-IP`: o backend o usa para limitar tentativas de login por IP. O exemplo não inclui os cabeçalhos de segurança nem os limites de requisições do proxy. Para tê-los, use Nginx com base em [infra/nginx/default.conf](infra/nginx/default.conf), trocando `backend:8000` e `frontend:3000` por `127.0.0.1:8000` e `127.0.0.1:3000` e ajustando os caminhos dos certificados.

Em produção, execute o backend e o frontend como serviços, por exemplo com systemd, e com um usuário sem privilégios. Os scripts de `scripts/` e `infra/scripts/` dependem do Docker. Sem ele, faça backup com `pg_dump` e copie a pasta `LOGOS_DIR`. Para gerar um link de redefinição de senha, execute em `backend/`, com o ambiente virtual ativado e as variáveis exportadas:

```bash
python -m app.cli.reset_password --url https://calc.exemplo.com.br -- usuario@exemplo.com.br
```

### Primeiros passos

Com Docker, abra `https://localhost` ou `https://IP-DO-SERVIDOR`. O navegador mostra um aviso de segurança porque o certificado é autoassinado. Sem Docker, abra o domínio configurado no proxy. Em seguida:

1. entre com a [conta administradora inicial](#conta-administradora-inicial);
2. altere a senha em "Minha conta";
3. ative o [2FA](#verificação-em-duas-etapas-2fa) no painel e depois em "Minha conta", de preferência com um aplicativo autenticador;
4. com Docker, [use um domínio próprio](#domínio-próprio-com-lets-encrypt) com certificado válido.

#### Conta administradora inicial

Na primeira instalação, o `./setup.sh`, com ou sem `--pull`, cria a conta `admin@calceletrica.com` com uma senha aleatória de 16 caracteres. O endereço de acesso, o e-mail e a senha aparecem no terminal ao concluir.

- **A senha é exibida uma única vez.** O banco guarda apenas o hash, e ela não é gravada em arquivos nem em logs. Se o script for executado sem um terminal, como em uma automação, a senha não é exibida.
- **Se perder a senha,** defina outra com `./scripts/reset_password.sh admin@calceletrica.com --senha`.
- **Se já houver um administrador,** nada é criado nem alterado. O script apenas informa que ele existe.

Sem Docker, crie a conta com o backend já iniciado. Execute em `backend/`, com o ambiente virtual ativado e as variáveis exportadas:

```bash
python -m app.cli.create_admin
```

> `admin@calceletrica.com` serve para entrar no sistema e não corresponde a uma caixa de e-mail sua. Antes de configurar o SMTP, crie uma conta com o seu e-mail, [torne-a administradora](#painel-do-administrador) e desative a conta inicial. Caso contrário, links de redefinição de senha e códigos de 2FA por e-mail dessa conta seriam enviados a um endereço que você não controla.

#### Executar o setup novamente

O `setup.sh` pode ser executado novamente: os segredos do `.env`, os certificados e as contas existentes são preservados. Para incluir um domínio ou IP no certificado autoassinado, informe-os na primeira execução:

```bash
TLS_DOMAIN=calc.exemplo.com.br TLS_IP=203.0.113.10 ./setup.sh --pull
```

> **Guarde uma cópia segura do `.env`.**
>
> - O PostgreSQL grava a senha ao criar o volume de dados. Se o `.env` for gerado de novo, a nova senha não abrirá o banco existente.
> - Não altere o `SECRET_KEY` depois de salvar segredos no painel ou ativar o 2FA. Ele criptografa esses dados: com outra chave, a senha de SMTP, o token da API e os aplicativos autenticadores precisam ser cadastrados de novo.

## Funcionalidades

**Projeto elétrico**

- **Dimensionamento residencial e comercial:** corrente de projeto, condutores de fase e proteção, disjuntores, proteção geral, queda de tensão e equilíbrio de fases.
- **Obras-modelo:** apartamento de 2 quartos, casa de 3 quartos e loja ou sala comercial.
- **Quadro de distribuição:** diagrama do QDC e lista de materiais.
- **Memorial de cálculo em PDF:** com logo, dados do cliente e responsável técnico.
- **Diagramas de ligação:** 30 esquemas revisados, em vista de montagem ou esquemática, prontos para impressão em A4.

**Contas e administração**

- **Contas de usuário:** cada conta tem suas obras, logo e dados de responsável técnico.
- **Recuperação de senha:** link por e-mail. Sem SMTP configurado, a tela avisa o usuário, e o administrador atende o pedido.
- **2FA opcional:** por aplicativo autenticador (TOTP), e-mail ou API externa. A opção só aparece no perfil dos usuários quando o administrador a ativa.
- **Painel do administrador:** gestão de usuários e configuração de SMTP e 2FA, com segredos criptografados no banco.

### Critérios de cálculo

| Parâmetro | Valor adotado |
| --- | --- |
| Condutor | Cobre com isolação de PVC 70 °C |
| Método de instalação | B1 |
| Resistividade do cobre | 0,0206 Ω·mm²/m, na temperatura de regime de 70 °C |
| Queda de tensão máxima | 4% nos circuitos terminais |
| Fatores de correção | Temperatura (FCT) e agrupamento (FCA) |

## Arquitetura

| Camada | Tecnologia |
| --- | --- |
| Proxy e TLS | Nginx 1.27 |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Backend | Python 3.12, FastAPI, SQLAlchemy assíncrono, Pydantic |
| Banco de dados | PostgreSQL 16 |
| Sessões e limite de requisições | Redis 7 |
| PDF e imagens | ReportLab e Pillow |
| Mobile | Capacitor 9 (configuração base) |

```text
calc-eletrica/
├── setup.sh                  instalação em um comando
├── docker-compose.yml        os 5 serviços
├── docker-compose.ghcr.yml   opcional: imagens prontas do GHCR
├── docker-compose.smtp.yml   opcional: saída de rede para SMTP e API de 2FA
├── .env.example              modelo das variáveis de ambiente
├── backend/                  API, motor de cálculo, PDF e testes
├── frontend/                 interface web e configuração do Capacitor
├── infra/nginx/              configuração do proxy
├── infra/scripts/            emissão e renovação de certificados
├── scripts/                  backup, restauração, senhas e verificações
└── docs/screenshots/         capturas de tela
```

## Configuração

O `setup.sh` já deixa o `.env` pronto. Para configurar manualmente, copie o [.env.example](.env.example) e substitua todos os valores de exemplo. `DATABASE_URL` deve usar a mesma senha de `POSTGRES_PASSWORD`, e `REDIS_URL`, a mesma de `REDIS_PASSWORD`.

### Acesso por qualquer IP ou domínio

Com `ALLOW_SAME_ORIGIN=true`, valor padrão, a aplicação funciona por qualquer IP ou domínio que chegue ao Nginx por HTTPS, sem editar o `.env`. O backend compara a origem da requisição com o endereço informado pelo proxy e recusa as demais.

Preencha `ALLOWED_ORIGINS` somente se um site em outro endereço precisar chamar a API. Em produção, essas origens devem usar HTTPS e não podem conter `*`.

### Endereço com prefixo (`BASE_PATH`)

Por padrão, `BASE_PATH` fica vazio e o sistema abre na raiz, em `https://servidor/`. Não é preciso configurar nada.

Defina um prefixo somente se o servidor já tiver um proxy reverso que divida o mesmo endereço entre vários sistemas:

```dotenv
BASE_PATH=/eletrica
```

- **Exige build local.** O prefixo é gravado no frontend durante o build. Execute `./setup.sh`, sem `--pull`, e repita ao mudar o valor. As imagens prontas do GHCR funcionam apenas na raiz.
- **O proxy fica por sua conta.** O Nginx deste repositório atende só a raiz. No seu proxy, envie `/eletrica/api/` ao backend sem o prefixo `/eletrica/api`, e `/eletrica` ao frontend com o caminho inteiro.
- **`APP_PUBLIC_URL` continua sem caminho,** como `https://calc.exemplo.com.br`. O prefixo é acrescentado aos links de redefinição de senha.

### Limite de tentativas de login

| Contagem | Limite padrão |
| --- | --- |
| Por IP | 10 tentativas em 5 minutos |
| Por IP e conta | 5 tentativas em 5 minutos |
| Por conta, somando todos os IPs | 50 senhas erradas em 15 minutos |

Endereços IPv6 são agrupados por `/64`, a faixa que um único cliente costuma controlar. O limite por conta termina sozinho em até 15 minutos, é zerado quando a senha é redefinida pelo link e não se aplica às redes em que a conta entrou nos últimos 30 dias. Assim, errar a senha de alguém de propósito não impede essa pessoa de entrar de onde costuma acessar.

### Domínio próprio com Let's Encrypt

1. Crie um registro DNS do tipo A apontando o domínio para o IP público do servidor e libere as portas 80 e 443.
2. Com os containers em execução, emita e ative o certificado:

   ```bash
   ./infra/scripts/enable-ssl.sh calc.exemplo.com.br voce@exemplo.com.br
   ```

3. Agende a renovação no `crontab`:

   ```cron
   0 3,15 * * * /caminho/para/calc-eletrica/infra/scripts/renew-ssl.sh >> /var/log/calceletrica-ssl-renew.log 2>&1
   ```

Os dois scripts recarregam o Nginx sem derrubar o serviço. O `renew-ssl.sh` só troca o certificado quando há uma versão nova.

### Painel do administrador

O painel fica em `/admin/configuracoes`, no item "Configurações" do menu, e só abre para contas com `role = 'admin'`. O `setup.sh` cria a [primeira delas](#conta-administradora-inicial). As contas criadas pela tela de cadastro são comuns. Para tornar uma delas administradora, execute no servidor, trocando o e-mail:

```bash
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE users SET role = '"'"'admin'"'"' WHERE email = '"'"'voce@exemplo.com.br'"'"'"'
```

Sem Docker:

```bash
sudo -u postgres psql -d calc_eletrica -c "UPDATE users SET role = 'admin' WHERE email = 'voce@exemplo.com.br'"
```

| Aba | O que permite |
| --- | --- |
| E-mail (SMTP) | Configurar o servidor, o remetente e o endereço público do sistema, e enviar um e-mail de teste |
| 2FA | Ativar o recurso, escolher o provedor e exigi-lo dos administradores |
| Usuários | Buscar contas, gerar link de redefinição, definir senha, remover o 2FA, ativar, desativar e excluir |

A exclusão pede a confirmação do e-mail, é definitiva e apaga também as obras do usuário. Para apenas impedir o acesso, desative a conta. O administrador não pode desativar nem excluir a própria conta.

### Saída de rede para SMTP e API externa

Nas instalações com Docker, o backend não acessa a internet, por segurança. Para usar um servidor SMTP ou a API externa de 2FA, adicione ao `.env` e execute `docker compose up -d`:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.smtp.yml
```

Se você usa as imagens prontas, mantenha o arquivo delas na lista:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.smtp.yml:docker-compose.ghcr.yml
```

### Recuperação de senha

O link "Esqueci minha senha" envia por e-mail um endereço de uso único, válido por 30 minutos (`RESET_TOKEN_EXPIRE_MINUTES`). Configure o SMTP no painel ou pelas variáveis `SMTP_*` do [.env.example](.env.example). O painel tem prioridade.

> Preencha o endereço público do sistema sempre que usar SMTP. Sem ele, o link usa o endereço informado na requisição, e um atacante pode forjá-lo para capturar o token e assumir a conta.

Sem SMTP, a tela orienta o usuário a procurar o administrador, que atende o pedido na aba Usuários ou pelo terminal do servidor:

```bash
./scripts/reset_password.sh usuario@exemplo.com.br https://calc.exemplo.com.br   # gera um link temporário
./scripts/reset_password.sh usuario@exemplo.com.br --senha                       # define a nova senha
```

Toda redefinição encerra as sessões abertas da conta.

### Verificação em duas etapas (2FA)

Vem desligada. Depois que o administrador a ativa no painel, cada usuário a configura em "Minha conta". Há três provedores:

- **Aplicativo autenticador (TOTP):** Google Authenticator, Authy e similares.
- **E-mail:** código de 6 dígitos enviado pelo SMTP configurado.
- **API externa:** o sistema envia um `POST` para a sua URL, com `Authorization: Bearer <token>` e o corpo `{"email", "name", "code", "expires_in"}`. A URL deve usar HTTPS e responder com status 2xx.

Se um usuário perder o acesso ao segundo fator, ou se o envio de códigos falhar, desative-o na aba Usuários ou pelo terminal:

```bash
./scripts/reset_password.sh usuario@exemplo.com.br --desativar-2fa
```

## Operação

```bash
docker compose ps                               # estado dos serviços
docker compose logs -f backend frontend nginx   # logs
curl -k https://localhost/api/health            # verificar a API
```

Para aplicar uma nova versão, siga a atualização da sua opção de instalação: [imagens prontas](#opção-1-docker-com-imagens-prontas-recomendado) ou [build local](#opção-2-docker-com-build-local).

### Scripts

| Script | Função |
| --- | --- |
| `./setup.sh` | Instala e sobe o sistema, compilando as imagens |
| `./setup.sh --pull` | Instala e sobe o sistema com as imagens prontas |
| `./scripts/reset_password.sh <email> [endereço]` | Gera um link de redefinição de senha |
| `./scripts/reset_password.sh <email> --senha` | Define a nova senha |
| `./scripts/reset_password.sh <email> --desativar-2fa` | Remove o 2FA da conta |
| `./scripts/backup_db.sh` | Faz backup do banco e das logos |
| `./scripts/restore_db.sh <arquivo.dump>` | Restaura o banco |
| `./scripts/check.sh [--fast]` | Executa lint, tipos e testes |
| `./infra/scripts/enable-ssl.sh <domínio> <email>` | Emite o certificado Let's Encrypt |
| `./infra/scripts/renew-ssl.sh` | Renova o certificado |

### Backup e restauração

```bash
./scripts/backup_db.sh
./scripts/restore_db.sh backups/calceletrica_AAAAMMDD_HHMMSS.dump
```

O backup gera, em `backups/`, um arquivo do PostgreSQL e outro com as logos, ambos com SHA-256. Por padrão, os arquivos são mantidos por 14 dias.

A restauração **substitui os dados atuais do banco** e pede confirmação. Ela não inclui as logos, que devem ser extraídas manualmente do arquivo `logos_*.tar.gz` para o volume `logos_data`.

## Segurança

- Backend e frontend rodam sem root (`UID 10001`), com sistema de arquivos somente leitura e sem capabilities do Linux.
- Somente o Nginx publica portas. PostgreSQL e Redis ficam restritos à rede interna do Compose.
- Senhas com Argon2id, 2FA opcional, proteção CSRF e validação de origem.
- Segredos de SMTP, API e 2FA criptografados no banco.
- Limite de requisições no Nginx e no Redis para login, cadastro, recuperação de senha, códigos 2FA, upload e geração de PDF.
- Logs de auditoria com segredos mascarados.

Nunca versione `.env`, chaves privadas, certificados ou backups. Para relatar uma vulnerabilidade, siga o [SECURITY.md](SECURITY.md).

## Desenvolvimento

### Testes

O backend tem 136 testes automatizados com `pytest`. Para executá-los em Docker, a partir da raiz do repositório:

```bash
docker build -t calc-eletrica-backend:latest backend
docker build -t calc-eletrica-backend:test -f backend/Dockerfile.test backend
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v
```

Refaça as duas imagens sempre que `backend/requirements.txt` mudar. Com elas criadas, `./scripts/check.sh --fast` executa ESLint, TypeScript e `pytest`. Sem `--fast`, também constrói as imagens do Compose.

Para executar os testes sem Docker, com Python 3.12:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
pytest -v
```

### Frontend

Requer Node.js 22:

```bash
cd frontend
npm ci
npm run dev
```

A interface abre em `http://localhost:3000`. As chamadas à API usam o prefixo `/api` e dependem de um proxy para o backend, função que o Nginx cumpre no Compose.

### API

O Nginx publica a API em `/api/v1/`. A documentação interativa do FastAPI (`/docs`) fica desativada em produção e só é habilitada no backend com `DEBUG=true` e `APP_ENV` diferente de `production`.

### Mobile

A configuração base do Capacitor está em [frontend/capacitor.config.ts](frontend/capacitor.config.ts). O aplicativo carrega a interface do servidor definido em `CAPACITOR_SERVER_URL`. Os projetos nativos de Android e iOS ainda não fazem parte do repositório.

## Contribuição

- [CONTRIBUTING.md](CONTRIBUTING.md): como propor mudanças.
- [SECURITY.md](SECURITY.md): como relatar vulnerabilidades.
- [briefing.md](briefing.md): documentação técnica detalhada.

## Licença

Distribuído sob a licença MIT. Consulte o arquivo [LICENSE](LICENSE).
