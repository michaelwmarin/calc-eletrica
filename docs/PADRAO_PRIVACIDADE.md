# Padrão de transparência e privacidade

Como o CalcElétrica, módulo da suíte CalcObra, informa os dados que guarda e registra o aceite dos termos. É um ponto de partida técnico: os textos devem ser revistos por quem responde pelo site e, em uso comercial, por um advogado.

## Dados que o sistema guarda

Os textos de `/privacidade` e `/termos` só afirmam o que está nesta lista. Ao mudar o código, confira os dois.

### No servidor

| Dado | Onde | Prazo |
| --- | --- | --- |
| Nome, e-mail, perfil e data de criação | `users` | Enquanto a conta existir |
| Senha | `users`, só o hash Argon2id | Enquanto a conta existir |
| Chave do 2FA por aplicativo | `users`, criptografada | Até desativar o 2FA |
| Data e versão dos termos aceitos | `users` | Enquanto a conta existir |
| Nome e registro do responsável técnico | `users` | Enquanto a conta existir |
| Obras e circuitos | `projects`, `circuits` | Até excluir a obra ou a conta |
| Logo | Volume de logos | Até remover a logo ou excluir a conta |
| Auditoria: data, IP, ação e conta mascarada | `audit_events` | 90 dias |
| Sessões | Redis | 8 horas |
| Contagens de tentativas | Redis | Até 1 hora na configuração padrão |
| Redes de onde a conta já entrou | Redis | 30 dias |
| Logs do Nginx e dos serviços | Docker | Rotação por tamanho: 5 arquivos de 10 MB por serviço |
| Backups | `backups/` | 14 dias na configuração padrão |

### No navegador

| Item | Tipo | Conteúdo | Prazo |
| --- | --- | --- | --- |
| `session_id` | Cookie `HttpOnly`, `Secure`, `SameSite=Lax` | Identificador da sessão | 8 horas ou até sair |
| `csrf_token` | Cookie `Secure`, `SameSite=Lax` | Proteção contra pedidos de outros sites | 8 horas ou até sair |
| `calceletrica:pdf_project:<id da obra>` | `localStorage` | **Nome do cliente**, observações e orientação da folha do memorial | Até limpar os dados do site |
| `calceletrica:pdf_rt` | `localStorage` | Nome e registro do responsável técnico, gravados por versões antigas | Até salvar o responsável na conta |

O nome do cliente é dado pessoal de um terceiro. Ele passa pelo servidor ao gerar o PDF, não é gravado no banco e **não é apagado ao sair da conta nem ao excluir a obra**. Por isso as duas páginas legais orientam a limpar os dados do site em computadores compartilhados, mesmo quando o administrador usa um texto próprio.

Não há fontes, scripts, imagens ou ferramentas de análise de outros sites. Como os dois cookies são estritamente necessários, não há aviso de cookies.

## Configuração

Valor em vigor, **campo a campo**: o do painel, se não estiver vazio; senão, o do `.env`.

| Campo | Variável | Limite |
| --- | --- | --- |
| Nome do responsável | `LEGAL_OPERATOR_NAME` | 160 |
| E-mail de contato | `LEGAL_CONTACT_EMAIL` | 254 |
| Documento | `LEGAL_DOCUMENT` | 40 |
| Versão dos termos | `LEGAL_VERSION` | 32; vazia, usa a data dos textos padrão |
| Link de contato | Só no painel | 500; somente `http://` ou `https://` |
| Textos das duas páginas | Só no painel | 20.000 caracteres cada |

Os textos padrão estão em `frontend/src/app/privacidade/page.tsx` e `frontend/src/app/termos/page.tsx`. O modelo open source do painel está em `backend/app/services/legal_preset.py`. Não coloque nomes, e-mails nem documentos reais no código.

## Rotas

| Rota | Acesso | Comportamento |
| --- | --- | --- |
| `GET /api/v1/auth/capabilities` | Pública | Dados do rodapé, sem os textos |
| `GET /api/v1/legal` | Pública | Dados em vigor e textos; `null` indica o texto padrão |
| `GET /api/v1/admin/settings/legal` | Administrador | Valores salvos, valores do `.env` e modelo open source |
| `PUT /api/v1/admin/settings/legal` | Administrador, com CSRF | Substitui todos os campos; valor inválido recebe `422` |

A auditoria registra `admin.legal_updated` com os nomes dos campos alterados e a versão, nunca o conteúdo.

## Exibição

- O texto do painel vira elementos do React, sem `dangerouslySetInnerHTML`. Linha em branco separa parágrafos, `## ` cria um subtítulo e `- ` cria um item de lista. HTML aparece como texto.
- Abaixo de um texto próprio ficam sempre o responsável, a lista de cookies e os dados do navegador. Eles vêm do código, e o painel não os altera.
- Se o servidor não responder, a página mostra o texto padrão com um aviso.

## Aceite

- A caixa do cadastro começa desmarcada. O servidor exige `accepted_terms: true` e grava a data, em UTC, e a versão em vigor.
- Contas antigas e contas criadas pelo administrador ficam com os dois campos nulos e não são bloqueadas.
- O sistema não pede um novo aceite quando os termos mudam. Se a mudança exigir isso, avise os usuários.

## Ao mudar os textos ou os dados guardados

1. Texto do painel: atualize também a versão.
2. Texto padrão: atualize `DEFAULT_LEGAL_VERSION`, em `backend/app/core/legal.py`, no mesmo commit.
3. Dado, prazo, cookie ou item de `localStorage` novo: atualize as tabelas deste arquivo, `frontend/src/components/legal/TechnicalFacts.tsx`, a página de privacidade e o modelo open source.
4. Cookie que não seja estritamente necessário: antes de usá-lo, implemente o pedido de consentimento, com a recusa tão fácil quanto o aceite.
5. Envio de dados a um serviço externo, como um provedor de IA: informe antes o fornecedor, o país, os dados enviados e o prazo de guarda.
