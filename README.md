# CalcElétrica

Aplicação web para dimensionamento de instalações elétricas residenciais e comerciais, com referência à ABNT NBR 5410. A partir das cargas da obra, calcula circuitos, condutores, proteções e queda de tensão, monta o quadro de distribuição e gera o memorial de cálculo em PDF.

O CalcElétrica é o módulo de instalações elétricas da suíte **CalcObra** e funciona de forma independente.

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

As opções com Docker requerem Linux com `openssl`, Docker Engine, Docker Compose v2 e as portas 80 e 443 livres. As imagens prontas exigem o Compose 2.24 ou mais recente e um servidor `amd64` (x86-64) ou `arm64`.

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
3. baixa as imagens do GitHub Container Registry (GHCR), grava essa escolha em `COMPOSE_FILE` no `.env`, cria as tabelas do banco e sobe os 5 containers: Nginx, frontend, backend, PostgreSQL e Redis;
4. cria a conta administradora `admin@calceletrica.com`, se o banco ainda não tiver nenhuma, e mostra a senha no terminal.

Depois, siga os [primeiros passos](#primeiros-passos).

Se o `.env` e os certificados já existirem, também é possível subir sem o script:

```bash
docker compose -f docker-compose.yml -f docker-compose.ghcr.yml run --rm backend alembic upgrade head
docker compose -f docker-compose.yml -f docker-compose.ghcr.yml up -d
```

O primeiro comando cria as tabelas em um banco vazio. Se o banco já tiver dados, use o [`migrate_db.sh`](#migrações-do-banco). Nesse caso, a conta administradora não é criada automaticamente: depois de subir, execute `docker compose exec backend python -m app.cli.create_admin`. Repita também os dois `-f` nos demais comandos ou adicione ao `.env`:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.ghcr.yml
```

Para atualizar o sistema:

```bash
git pull
docker compose pull
./scripts/migrate_db.sh
docker compose up -d
docker compose restart nginx
```

O `git pull` atualiza os arquivos do Compose e do Nginx. O `migrate_db.sh` faz um backup e aplica as [migrações do banco](#migrações-do-banco), se houver. O `restart` faz o Nginx encontrar os containers recriados.

> Se o download falhar com `denied` ou `unauthorized`, as imagens ainda não estão públicas. Entre com `docker login ghcr.io`, usando um token do GitHub com a permissão `read:packages`, ou use a opção 2.

### Opção 2: Docker com build local

```bash
./setup.sh
```

O script faz a mesma preparação da opção 1, mas constrói as imagens a partir do código. Depois de alterar o código ou baixar uma nova versão, reconstrua:

```bash
docker compose build
./scripts/migrate_db.sh
docker compose up -d
docker compose restart nginx
```

O `migrate_db.sh` faz um backup e aplica as [migrações do banco](#migrações-do-banco), se houver.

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

**3. Backend.** O `alembic` cria as tabelas:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
set -a; . ./.env; set +a
alembic upgrade head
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

> `admin@calceletrica.com` serve para entrar no sistema e não corresponde a uma caixa de e-mail sua. Antes de configurar o SMTP, crie na aba Usuários do [painel](#painel-do-administrador) uma conta de administrador com o seu e-mail, entre com ela e desative a conta inicial. Caso contrário, links de redefinição de senha e códigos de 2FA por e-mail dessa conta seriam enviados a um endereço que você não controla.

#### Endereço público e origens

Ao criar o `.env`, o `setup.sh` pergunta o endereço público e as origens permitidas. Pressione Enter para aceitar o padrão, `https://localhost`. Para informar os valores sem perguntas:

```bash
./setup.sh --pull --url https://calc.exemplo.com.br --cors-origins https://calc.exemplo.com.br,https://app.exemplo.com.br
```

As variáveis de ambiente `PUBLIC_APP_URL` e `CORS_ORIGINS` têm o mesmo efeito, e as opções prevalecem sobre elas. Se só o endereço for informado, ele também é usado como origem. Sem um terminal, o script não pergunta nada. Se o `.env` já existir, ele não é alterado: edite as duas variáveis no arquivo e execute `docker compose up -d backend`.

Outras variáveis de ambiente gravadas no `.env` novo: `ALLOW_PUBLIC_REGISTRATION` ([cadastro público](#cadastro-público)) e `LEGAL_*` ([privacidade e termos](#privacidade-e-termos)). O script não pergunta por elas.

#### Executar o setup novamente

O `setup.sh` pode ser executado novamente: os segredos do `.env`, os certificados e as contas existentes são preservados. Se o banco tiver dados e migrações pendentes, o script para antes de atualizar a aplicação e indica o [`migrate_db.sh`](#migrações-do-banco). Para incluir um domínio ou IP no certificado autoassinado, informe-os na primeira execução:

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

- **Contas de usuário:** cada conta tem suas obras, logo e dados de responsável técnico. O administrador cria as contas ou libera o cadastro público.
- **Recuperação de senha:** link por e-mail. Sem SMTP configurado, a tela avisa o usuário, e o administrador atende o pedido.
- **2FA opcional:** por aplicativo autenticador (TOTP), e-mail ou API externa. A opção só aparece no perfil dos usuários quando o administrador a ativa.
- **Painel do administrador:** gestão de usuários, configuração de SMTP e 2FA, com segredos criptografados no banco, e consulta da auditoria.
- **Privacidade e termos:** páginas públicas, rodapé com o responsável pelo site e registro do aceite no cadastro.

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
├── docker-compose.hub.yml    opcional: uso atrás de um proxy central
├── .env.example              modelo das variáveis de ambiente
├── backend/                  API, motor de cálculo, PDF e testes
├── frontend/                 interface web e configuração do Capacitor
├── infra/nginx/              configuração do proxy
├── infra/scripts/            emissão e renovação de certificados
├── scripts/                  migrações, backup, restauração, senhas e verificações
├── e2e/                      testes de interface com Playwright
└── docs/                     padrão de privacidade e capturas de tela
```

## Configuração

O `setup.sh` já deixa o `.env` pronto. Para configurar manualmente, copie o [.env.example](.env.example) e substitua todos os valores de exemplo. `DATABASE_URL` deve usar a mesma senha de `POSTGRES_PASSWORD`, e `REDIS_URL`, a mesma de `REDIS_PASSWORD`.

### Acesso por qualquer IP ou domínio

Com `ALLOW_SAME_ORIGIN=true`, valor padrão, a aplicação funciona por qualquer IP ou domínio que chegue ao Nginx por HTTPS, sem editar o `.env`. O backend compara a origem da requisição com o endereço informado pelo proxy e recusa as demais.

Preencha `CORS_ORIGINS` se um site em outro endereço precisar chamar a API ou se usar `ALLOW_SAME_ORIGIN=false`. Separe as origens por vírgula. Em produção, elas devem usar HTTPS, e `*` nunca é aceito.

| Variável | Nome antigo | Uso |
| --- | --- | --- |
| `CORS_ORIGINS` | `ALLOWED_ORIGINS` | Outras origens que podem chamar a API |
| `PUBLIC_APP_URL` | `APP_PUBLIC_URL` | Endereço público usado nos links enviados por e-mail |

Os nomes antigos continuam funcionando, mas só são usados se o novo estiver ausente ou vazio. Sem nenhum dos dois, o valor é `https://localhost`. Esse endereço não serve para links enviados por e-mail: com ele, o sistema usa o endereço da requisição, como explica a [recuperação de senha](#recuperação-de-senha).

### Endereço com prefixo (`BASE_PATH`)

Por padrão, `BASE_PATH` fica vazio e o sistema abre na raiz, em `https://servidor/`. Não é preciso configurar nada.

Defina um prefixo somente se o servidor já tiver um proxy reverso que divida o mesmo endereço entre vários sistemas:

```dotenv
BASE_PATH=/eletrica
```

- **Exige build local.** O prefixo é gravado no frontend durante o build. Execute `./setup.sh`, sem `--pull`, e repita ao mudar o valor. As imagens prontas do GHCR funcionam apenas na raiz.
- **O proxy fica por sua conta.** O Nginx deste repositório atende só a raiz. No seu proxy, envie `/eletrica/api/` ao backend sem o prefixo `/eletrica/api`, e `/eletrica` ao frontend com o caminho inteiro.
- **`PUBLIC_APP_URL` continua sem caminho,** como `https://calc.exemplo.com.br`. O prefixo é acrescentado aos links de redefinição de senha.

### Proxy central (`docker-compose.hub.yml`)

Use este arquivo se um proxy reverso do servidor já ocupa as portas 80 e 443. Com ele, o Nginx deste repositório não sobe por padrão. No `.env`:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.hub.yml
```

Se já usa outros arquivos, como `docker-compose.smtp.yml` ou `docker-compose.ghcr.yml`, mantenha-os na lista. Se o Nginx do projeto já estava em execução, remova o container e suba o sistema:

```bash
docker compose --profile standalone rm -sf nginx
docker compose up -d
```

- **Rede:** conecte o proxy central à rede `internal_net` deste projeto, que se chama `calc-eletrica_internal_net` se o nome do projeto for o padrão. Se o proxy atende vários sistemas, use os nomes dos containers, pois `backend` e `frontend` podem se repetir entre eles.
- **Rotas:** envie `/api/` ao backend, na porta 8000, sem o prefixo `/api`, e o restante ao frontend, na porta 3000. Para dividir o mesmo endereço entre sistemas, veja [`BASE_PATH`](#endereço-com-prefixo-base_path).
- **Cabeçalhos:** defina `X-Real-IP`, `X-Forwarded-Host` e `X-Forwarded-Proto` no proxy, sem repassar os valores enviados pelo cliente. O backend depende deles para limitar o login e validar a origem. Os cabeçalhos de segurança e os limites de [infra/nginx/default.conf](infra/nginx/default.conf) também passam a ser responsabilidade do proxy central.
- **Logs de acesso:** o endereço de redefinição de senha contém um token. Omita dos logs do proxy central os parâmetros `token=` e `q=`, na requisição e no `Referer`, como fazem os blocos `map` de [infra/nginx/default.conf](infra/nginx/default.conf).
- **Atualização:** troque `docker compose restart nginx` pela recarga do proxy central.
- **Certificado:** os scripts de `infra/scripts/` dependem do Nginx do projeto e não funcionam neste modo.

> **Já tinha um `docker-compose.hub.yml` criado localmente?** Antes do `git pull` que traz a versão do repositório, mova o seu arquivo: `mv docker-compose.hub.yml docker-compose.hub.yml.local`. Sem isso, o Git recusa a atualização ou, se o arquivo estiver em `.git/info/exclude`, pode sobrescrevê-lo sem avisar. Depois, compare os dois. Não execute `docker compose` entre a mudança e o fim do `git pull`, pois o `COMPOSE_FILE` ainda aponta para o arquivo.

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

O painel fica em `/admin/configuracoes`, no item "Configurações" do menu, e só abre para contas com `role = 'admin'`. O `setup.sh` cria a [primeira delas](#conta-administradora-inicial). Ele pode criar outras na aba Usuários. As contas criadas pela tela de cadastro são comuns. Para tornar uma conta existente administradora, execute no servidor, trocando o e-mail:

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
| Usuários | Abrir ou fechar o cadastro público, criar contas, buscar, gerar link de redefinição, definir senha, remover o 2FA, ativar, desativar e excluir |
| Privacidade | Editar o responsável, o contato, a versão e os textos de `/privacidade` e `/termos` |
| Auditoria | Consultar acessos e alterações dos últimos 90 dias |

A exclusão pede a confirmação do e-mail, é definitiva e apaga também as obras do usuário. Para apenas impedir o acesso, desative a conta. O administrador não pode desativar nem excluir a própria conta.

### Cadastro público

**Vem fechado.** Só o administrador cria contas, em Configurações, aba Usuários, botão "Novo usuário". Com o cadastro fechado, a API recusa o pedido com `403` e o link "Criar conta" não aparece.

Para que qualquer visitante possa criar a própria conta em `/cadastro`, marque "Permitir cadastro público" na mesma aba. A mudança vale na hora. O padrão do servidor fica no `.env`:

```dotenv
ALLOW_PUBLIC_REGISTRATION=false
```

A escolha do painel prevalece sobre o `.env` até você clicar em "Usar o valor do .env".

> **Ao atualizar uma instalação antiga,** o cadastro, que era sempre aberto, passa a ficar fechado. As contas existentes não mudam. Para mantê-lo aberto, defina `ALLOW_PUBLIC_REGISTRATION=true` antes de recriar o backend.

### Privacidade e termos

As páginas `/privacidade` e `/termos` e o rodapé de todas as telas mostram quem responde pelo site. Os textos padrão descrevem o que o sistema guarda. Revise-os antes de abrir o site ao público e, em uso comercial, consulte um advogado.

| Variável | Uso |
| --- | --- |
| `LEGAL_OPERATOR_NAME` | Nome do responsável pelo site |
| `LEGAL_CONTACT_EMAIL` | E-mail de contato |
| `LEGAL_DOCUMENT` | CPF ou CNPJ, opcional |
| `LEGAL_VERSION` | Versão dos termos, com até 32 caracteres. Vazia, usa a data dos textos padrão |

Todos esses dados são **públicos**. O que for salvo na aba Privacidade prevalece, campo a campo. O link de contato e os textos próprios só podem ser definidos nela.

No cadastro público, a pessoa precisa concordar com os termos, e o sistema grava a data e a versão aceita. Contas criadas pelo administrador não têm esse registro. Os dados guardados, inclusive o nome do cliente, que fica só no navegador, estão em [docs/PADRAO_PRIVACIDADE.md](docs/PADRAO_PRIVACIDADE.md).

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

### Migrações do banco

O esquema do banco é controlado pelo Alembic. O backend não cria nem altera tabelas ao iniciar: ele confere a versão do banco e **não inicia se houver migrações pendentes**. O motivo aparece em `docker compose logs backend`.

Em toda atualização, depois de baixar ou construir a imagem nova e antes de `docker compose up -d`, execute:

```bash
./scripts/migrate_db.sh
```

O script verifica o banco e, se houver algo a aplicar, **faz primeiro um [backup](#backup-e-restauração)**. Se o backup falhar, nada é alterado. Guarde também uma cópia dele fora do servidor.

**Bancos criados antes das migrações.** Versões antigas criavam as tabelas ao iniciar e não registravam a versão do esquema. Na primeira atualização, o `migrate_db.sh` compara tabelas, colunas, índices e restrições com o esquema inicial e só registra a revisão `0001_baseline` se tudo coincidir. Os dados não são alterados.

Se houver diferenças, o script as lista e para. O motivo mais comum é atualizar a partir de uma versão muito antiga, que ainda não tinha todas as colunas. Nesse caso, faça o backup, inicie uma vez a última versão pública sem migrações (commit `c020fa1`), que completa o esquema, e depois volte à versão atual e repita o `migrate_db.sh`. **Não use `alembic stamp` para contornar o aviso:** o banco seria marcado como atualizado sem ter as colunas de que o sistema precisa.

**Sem Docker,** faça antes o backup com `pg_dump`. Depois do `git pull`, execute em `backend/`, com o ambiente virtual ativado e as variáveis exportadas, e reinicie o serviço:

```bash
pip install -r requirements.txt
python -m app.cli.migrate status   # situação do banco
python -m app.cli.migrate adopt    # só se a situação for "legacy"
alembic upgrade head
```

> Não execute `alembic downgrade` em um banco com dados reais: desfazer a revisão inicial apaga todas as tabelas. Para voltar a uma versão anterior do sistema, mantenha o banco como está ou restaure o backup.

### Auditoria

Acessos, falhas de login, alterações de contas e de configurações, exclusão de obras e exportação de PDF são registrados em dois lugares:

- **no log do container,** em JSON, com o hash do e-mail: `docker compose logs backend`;
- **no banco,** na tabela `audit_events`, consultada na aba Auditoria. O e-mail é gravado mascarado, como `a***@exemplo.com`, e senhas, códigos e tokens nunca são gravados.

Os eventos do banco são apagados depois de **90 dias**. A limpeza é feita ao iniciar o backend e a cada 6 horas. Se uma mesma origem repetir falhas em excesso, o banco guarda um resumo, e o log do container, todos os eventos.

### Logs

Os logs do backend têm data em UTC, nível e origem. Endereços de e-mail, senhas de conexão e a parte da URL depois de `?` são omitidos.

`AUDIT_LOG_FILE` grava uma cópia da auditoria em arquivo. É opcional e exige um volume, porque o sistema de arquivos do backend é somente leitura. Crie um arquivo como `docker-compose.auditoria.yml`, inclua-o em `COMPOSE_FILE` e defina `AUDIT_LOG_FILE=/app/data/audit/audit.log`:

```yaml
services:
  backend:
    volumes:
      - audit_data:/app/data/audit
volumes:
  audit_data:
```

Se o caminho não puder ser gravado, o backend avisa no log e continua funcionando sem o arquivo.

### Rotação de logs

O Docker guarda até 5 arquivos de 10 MB por container, o que inclui os logs de auditoria do backend. Os mais antigos são descartados. O limite fica em `x-logging`, no `docker-compose.yml`.

Em uma instalação existente, a rotação só vale depois que os containers são recriados; `docker compose restart` não basta. O próximo `docker compose up -d` após a atualização recria os cinco:

- os logs dos containers antigos são apagados. Para guardá-los, execute antes `docker compose logs --no-color > logs-antigos.log`;
- **recriar o Redis encerra todas as sessões ativas,** e os usuários precisam entrar de novo. Links de redefinição de senha pendentes também deixam de valer;
- o sistema fica indisponível por alguns instantes. Prefira um horário de pouco uso.

Os dados do PostgreSQL e as logos são mantidos.

### Scripts

| Script | Função |
| --- | --- |
| `./setup.sh` | Instala e sobe o sistema, compilando as imagens |
| `./setup.sh --pull` | Instala e sobe o sistema com as imagens prontas |
| `./setup.sh --url <endereço> --cors-origins <lista>` | Define o endereço público e as origens ao criar o `.env` |
| `./scripts/reset_password.sh <email> [endereço]` | Gera um link de redefinição de senha |
| `./scripts/reset_password.sh <email> --senha` | Define a nova senha |
| `./scripts/reset_password.sh <email> --desativar-2fa` | Remove o 2FA da conta |
| `./scripts/migrate_db.sh` | Faz backup e aplica as migrações do banco |
| `./scripts/backup_db.sh` | Faz backup do banco e das logos |
| `./scripts/restore_db.sh <arquivo.dump>` | Restaura o banco |
| `./scripts/check.sh [--fast]` | Executa lint, tipos e testes |
| `./scripts/check-e2e.sh` | Executa os testes de interface em um ambiente descartável |
| `./infra/scripts/enable-ssl.sh <domínio> <email>` | Emite o certificado Let's Encrypt |
| `./infra/scripts/renew-ssl.sh` | Renova o certificado |

### Backup e restauração

```bash
./scripts/backup_db.sh
./scripts/restore_db.sh backups/calceletrica_AAAAMMDD_HHMMSS.dump
```

O backup gera, em `backups/`, um arquivo do PostgreSQL e outro com as logos, ambos com SHA-256. Por padrão, os arquivos são mantidos por 14 dias.

A restauração **substitui os dados atuais do banco** e pede confirmação. Ela não inclui as logos, que devem ser extraídas manualmente do arquivo `logos_*.tar.gz` para o volume `logos_data`.

Se o backup for de antes das [migrações](#migrações-do-banco), ele não contém a versão do esquema, e o registro que estava no banco permanece. Pare o backend antes de restaurar. Depois, apague o registro, migre e inicie o sistema:

```bash
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP TABLE IF EXISTS alembic_version"'
./scripts/migrate_db.sh
docker compose up -d
```

## Segurança

- Backend e frontend rodam sem root (`UID 10001`), com sistema de arquivos somente leitura e sem capabilities do Linux.
- Somente o Nginx publica portas. PostgreSQL e Redis ficam restritos à rede interna do Compose.
- Senhas com Argon2id, 2FA opcional, proteção CSRF e validação de origem.
- Segredos de SMTP, API e 2FA criptografados no banco.
- Limite de requisições no Nginx e no Redis para login, cadastro, recuperação de senha, códigos 2FA, upload e geração de PDF.
- Cadastro público fechado por padrão.
- Auditoria no log e no banco, sem segredos e com e-mails mascarados.

Nunca versione `.env`, chaves privadas, certificados ou backups. Para relatar uma vulnerabilidade, siga o [SECURITY.md](SECURITY.md).

## Desenvolvimento

### Testes

O backend tem 251 testes automatizados com `pytest`. Para executá-los em Docker, a partir da raiz do repositório:

```bash
docker build -t calc-eletrica-backend:latest backend
docker build -t calc-eletrica-backend:test -f backend/Dockerfile.test backend
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v
```

Os 19 testes de migração e auditoria que usam o banco são ignorados se não houver um PostgreSQL de teste. Para incluí-los, use um container descartável, sem rede externa:

```bash
docker run -d --rm --name calc-pg-teste --network none -e POSTGRES_PASSWORD=teste postgres:16-alpine
docker run --rm --network container:calc-pg-teste -v "$(pwd)/backend:/app" \
  -e TEST_POSTGRES_URL=postgresql+asyncpg://postgres:teste@127.0.0.1:5432/postgres \
  calc-eletrica-backend:test python -m pytest -v tests/test_migrations.py tests/test_audit_store.py
docker stop calc-pg-teste
```

Refaça as duas imagens sempre que `backend/requirements.txt` ou `backend/requirements-dev.txt` mudar. Com elas criadas, `./scripts/check.sh --fast` executa ESLint, TypeScript, `ruff` e `pytest`. Sem `--fast`, também constrói as imagens do Compose.

Os testes de interface usam Playwright e precisam apenas de Docker e `openssl`:

```bash
./scripts/check-e2e.sh
./scripts/check-e2e.sh tests/admin.spec.ts --project=desktop   # só um arquivo, em uma tela
```

O script constrói as imagens, sobe um ambiente sem acesso à rede, sob `/eletrica`, e remove tudo ao terminar. Ele não lê o `.env` nem publica portas. Em caso de falha, capturas e logs ficam em `e2e/test-results/`.

Para executar os testes do backend sem Docker, com Python 3.12:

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

O Nginx publica a API em `/api/v1/`. A documentação interativa vem desligada. Para abri-la em `/api/docs`, defina no `.env` e recrie o backend:

```dotenv
ENABLE_API_DOCS=true
```

Ela não depende do `DEBUG`, fica aberta a qualquer visitante e carrega o Swagger UI de um CDN externo. Por isso, o Nginx usa nesse endereço, e só com a opção ligada, uma política de segurança de conteúdo própria. Desligue-a depois de usar. Um proxy central precisa aceitar a política enviada pelo backend em `/api/docs`.

### Mobile

A configuração base do Capacitor está em [frontend/capacitor.config.ts](frontend/capacitor.config.ts). O aplicativo carrega a interface do servidor definido em `CAPACITOR_SERVER_URL`. Os projetos nativos de Android e iOS ainda não fazem parte do repositório.

## Contribuição

- [CONTRIBUTING.md](CONTRIBUTING.md): como propor mudanças.
- [SECURITY.md](SECURITY.md): como relatar vulnerabilidades.
- [briefing.md](briefing.md): documentação técnica detalhada.

## Licença

Distribuído sob a licença MIT. Consulte o arquivo [LICENSE](LICENSE).
