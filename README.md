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

Depois, abra `https://localhost` ou `https://IP-DO-SERVIDOR` e crie sua conta. O navegador mostra um aviso de segurança porque o certificado é autoassinado.

Próximos passos:

- [tornar sua conta administradora](#painel-do-administrador), para configurar e-mail e 2FA e gerenciar usuários;
- [usar um domínio próprio](#domínio-próprio-com-lets-encrypt) com certificado válido.

O script pode ser executado novamente: um `.env` e certificados já existentes são preservados. Para incluir um domínio ou IP no certificado autoassinado, informe-os na primeira execução:

```bash
TLS_DOMAIN=calc.exemplo.com.br TLS_IP=203.0.113.10 ./setup.sh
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

O painel fica em `/admin/configuracoes`, no item "Configurações" do menu, e só abre para contas com `role = 'admin'`. Nenhuma conta nasce administradora: crie a sua pela tela de cadastro e promova-a no servidor, trocando o e-mail:

```bash
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "UPDATE users SET role = '"'"'admin'"'"' WHERE email = '"'"'voce@exemplo.com.br'"'"'"'
```

| Aba | O que permite |
| --- | --- |
| E-mail (SMTP) | Configurar o servidor, o remetente e o endereço público do sistema, e enviar um e-mail de teste |
| 2FA | Ativar o recurso, escolher o provedor e exigi-lo dos administradores |
| Usuários | Buscar contas, gerar link de redefinição, definir senha, remover o 2FA, ativar, desativar e excluir |

A exclusão pede a confirmação do e-mail, é definitiva e apaga também as obras do usuário. Para apenas impedir o acesso, desative a conta. O administrador não pode desativar nem excluir a própria conta.

### Saída de rede para SMTP e API externa

Por segurança, o backend não acessa a internet. Para usar um servidor SMTP ou a API externa de 2FA, adicione ao `.env` e execute `docker compose up -d`:

```dotenv
COMPOSE_FILE=docker-compose.yml:docker-compose.smtp.yml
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
docker compose up -d --build                    # aplicar uma nova versão
curl -k https://localhost/api/health            # verificar a API
```

### Scripts

| Script | Função |
| --- | --- |
| `./setup.sh` | Instala e sobe o sistema |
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

O backend tem 95 testes automatizados com `pytest`. Para executá-los em Docker, a partir da raiz do repositório:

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

### Integração contínua

O [workflow de CI](.github/workflows/ci.yml) executa ESLint, TypeScript, build do frontend, `pytest` e build das imagens Docker a cada push ou pull request para `main`.

## Contribuição

- [CONTRIBUTING.md](CONTRIBUTING.md): como propor mudanças.
- [SECURITY.md](SECURITY.md): como relatar vulnerabilidades.
- [briefing.md](briefing.md): documentação técnica detalhada.

## Licença

Distribuído sob a licença MIT. Consulte o arquivo [LICENSE](LICENSE).
