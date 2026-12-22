# CalcElétrica

Aplicação web para dimensionamento de instalações elétricas residenciais e comerciais, com referência à ABNT NBR 5410. A partir das cargas da obra, calcula circuitos, condutores, proteções e queda de tensão, monta o quadro de distribuição e gera o memorial de cálculo em PDF.

> O CalcElétrica é uma ferramenta de apoio. A conformidade de uma instalação real depende dos dados informados, das normas aplicáveis e da revisão por profissional habilitado.

## Capturas de tela

<!--
Salve as imagens em docs/screenshots/ com os nomes abaixo e remova as marcas deste comentário.

| Página inicial | Dimensionamento da obra | Diagramas de ligação |
| --- | --- | --- |
| ![Página inicial](docs/screenshots/home.png) | ![Dimensionamento da obra](docs/screenshots/obra.png) | ![Diagramas de ligação](docs/screenshots/diagramas.png) |
-->

_Imagens em breve._

## Instalação rápida

Requisitos: Linux com `openssl`, Docker Engine e Docker Compose v2, e as portas 80 e 443 livres.

```bash
git clone https://github.com/michaelwmarin/calc-eletrica.git
cd calc-eletrica
./setup.sh
```

O `setup.sh`:

1. cria o `.env` com segredos aleatórios fortes e permissão `600`;
2. gera um certificado TLS autoassinado em `infra/certs/`;
3. constrói as imagens e sobe os 5 containers: Nginx, frontend, backend, PostgreSQL e Redis.

Depois, abra `https://localhost` ou `https://IP-DO-SERVIDOR` e crie sua conta. O navegador mostra um aviso de segurança porque o certificado é autoassinado. Para um certificado válido, veja [Domínio próprio com Let's Encrypt](#domínio-próprio-com-lets-encrypt).

O script pode ser executado novamente: um `.env` e certificados já existentes são preservados. Para incluir um domínio ou IP no certificado autoassinado, informe-os na primeira execução:

```bash
TLS_DOMAIN=calc.exemplo.com.br TLS_IP=203.0.113.10 ./setup.sh
```

> Guarde uma cópia segura do `.env`. O PostgreSQL grava a senha ao criar o volume de dados. Se o `.env` for apagado e gerado de novo, a nova senha não abrirá o banco existente.

## Funcionalidades

- **Dimensionamento:** corrente de projeto, seção dos condutores de fase e proteção, disjuntores, proteção geral, queda de tensão e equilíbrio de fases.
- **Obras-modelo:** apartamento de 2 quartos, casa de 3 quartos e loja ou sala comercial.
- **Quadro de distribuição:** diagrama do QDC e lista de materiais.
- **Memorial de cálculo em PDF:** com logo, dados do cliente e responsável técnico.
- **Diagramas de ligação:** catálogo com 30 esquemas revisados, em vista de montagem ou esquemática, prontos para impressão em A4.
- **Contas de usuário:** cada conta tem suas obras, logo e dados de responsável técnico.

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
├── setup.sh             instalação em um comando
├── docker-compose.yml   os 5 serviços
├── .env.example         modelo das variáveis de ambiente
├── backend/             API, motor de cálculo, PDF e testes
├── frontend/            interface web e configuração do Capacitor
├── infra/nginx/         configuração do proxy
├── infra/scripts/       emissão e renovação de certificados
├── scripts/             backup, restauração e verificações
└── docs/screenshots/    capturas de tela
```

## Configuração

O `setup.sh` já deixa o `.env` pronto. Para configurar manualmente, copie o [.env.example](.env.example) e substitua todos os valores de exemplo. `DATABASE_URL` deve usar a mesma senha de `POSTGRES_PASSWORD`, e `REDIS_URL`, a mesma de `REDIS_PASSWORD`.

### Acesso por qualquer IP ou domínio

Com `ALLOW_SAME_ORIGIN=true`, valor padrão, a aplicação funciona por qualquer IP ou domínio que chegue ao Nginx por HTTPS, sem editar o `.env`. O backend compara a origem da requisição com o endereço informado pelo proxy e recusa as demais.

Preencha `ALLOWED_ORIGINS` somente se um site em outro endereço precisar chamar a API. Em produção, essas origens devem usar HTTPS e não podem conter `*`.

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

Administradores veem o item "Configurações" no menu, com as abas E-mail (SMTP), 2FA e Usuários. Em Usuários é possível gerar links de redefinição, definir senhas, remover o 2FA e ativar, desativar ou excluir contas. A exclusão é definitiva e apaga também as obras do usuário. Para tornar uma conta administradora:

```bash
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE users SET role = '"'"'admin'"'"' WHERE email = '"'"'voce@exemplo.com.br'"'"'"'
```

O backend não tem saída de rede por padrão. Para usar um servidor SMTP ou a API externa de 2FA, adicione ao `.env` e execute `docker compose up -d`:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.smtp.yml
```

As senhas e tokens salvos no painel são criptografados com uma chave derivada do `SECRET_KEY`. Se ele for trocado, cadastre-os novamente.

### Recuperação de senha

O link "Esqueci minha senha" envia por e-mail um endereço temporário de uso único. Configure o SMTP no painel ou pelas variáveis `SMTP_*` do [.env.example](.env.example). O painel tem prioridade.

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
docker compose up -d --build                    # aplicar uma nova versão
curl -k https://localhost/api/health            # verificar a API
```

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

O backend tem 95 testes automatizados com `pytest`. Para executá-los em Docker, a partir da raiz do repositório:

```bash
docker build -t calc-eletrica-backend:latest backend
docker build -t calc-eletrica-backend:test -f backend/Dockerfile.test backend
docker run --rm -v "$(pwd)/backend:/app" calc-eletrica-backend:test python -m pytest -v
```

Com a imagem de teste criada, `./scripts/check.sh --fast` executa ESLint, TypeScript e `pytest`. Sem `--fast`, também constrói as imagens do Compose.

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

### Integração contínua

O [workflow de CI](.github/workflows/ci.yml) executa ESLint, TypeScript, build do frontend, `pytest` e build das imagens Docker a cada push ou pull request para `main`.

## Contribuição

Consulte o [CONTRIBUTING.md](CONTRIBUTING.md). A documentação técnica detalhada está no [briefing.md](briefing.md).

## Licença

Distribuído sob a licença MIT. Consulte o arquivo [LICENSE](LICENSE).
