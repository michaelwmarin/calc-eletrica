"""Textos prontos para uma instância sem fins comerciais ("Carregar modelo open source").

Única cópia: o painel a recebe da API. É um ponto de partida que o responsável pelo site deve revisar.
Marcação aceita: linha em branco, `## ` e `- `.
"""

from app.schemas.legal import LegalPreset

_TERMS = """\
Este site oferece o CalcElétrica, módulo da suíte CalcObra, um programa de código aberto para dimensionar instalações elétricas de baixa tensão. O uso é gratuito e sem fins comerciais. Ao criar uma conta, você concorda com estes termos.

## Os resultados precisam de verificação

Os cálculos seguem critérios da ABNT NBR 5410 e dependem dos dados informados. Eles não substituem o projeto nem a verificação por profissional habilitado, e não dispensam a emissão de ART ou TRT. Instalação elétrica malfeita causa choque e incêndio: não execute nada só com base neste sistema.

## Uso do sistema

- Use o sistema para fins lícitos e só com dados que você pode informar.
- Ao incluir dados de um cliente, você responde por ter autorização para isso.
- Não tente acessar contas ou obras de outras pessoas, contornar limites nem prejudicar o serviço.
- As obras e os textos que você cadastra continuam sendo seus.

## Sua conta

- Informe dados verdadeiros e mantenha a senha em segredo.
- Se estiver disponível, ative a verificação em duas etapas.
- Se suspeitar de acesso indevido, troque a senha e avise o responsável por este site.
- Contas que descumpram estes termos ou ponham o serviço em risco podem ser desativadas.

## Código aberto

O programa é distribuído sob a licença MIT, sem garantias, nos termos da própria licença. Ela trata do código: os dados e as contas deste site são de responsabilidade de quem o mantém, e não dos autores do programa.

## Disponibilidade e responsabilidade

O serviço é mantido de forma voluntária e pode mudar, passar por manutenção ou sair do ar. Guarde uma cópia em PDF dos memoriais importantes para você. Nada nestes termos afasta direitos garantidos por lei.

## Mudanças

Quando estes termos mudarem, a versão indicada no início da página também muda. Quem se cadastra pelo site tem a data e a versão do aceite registradas."""

_PRIVACY = """\
Este site usa o CalcElétrica, módulo da suíte CalcObra, um programa de código aberto, sem fins comerciais. Esta política explica quais dados ficam guardados e para quê.

Quem responde pelos dados é o responsável por este site, e não os autores do programa.

## Dados guardados no servidor

- Conta: nome, e-mail, perfil de acesso e data de criação. No cadastro pelo site, também a data e a versão dos termos aceitos.
- Senha: só o resultado de uma função irreversível. Ninguém consegue ler a senha, nem o administrador.
- Verificação em duas etapas, se você a ativar: a chave que confere os códigos, guardada com criptografia.
- Obras: nome, características da instalação e circuitos que você salvar.
- Responsável técnico e logo, se você preencher: nome, registro profissional e imagem usados no memorial.
- Segurança: registros de auditoria com data, endereço IP e ação, e contagens temporárias de tentativas de acesso.

## Dados guardados só no seu navegador

O nome do cliente e as observações do memorial ficam no armazenamento local do navegador em que foram digitados. Eles passam pelo servidor ao gerar o PDF, mas não são gravados no banco. Sair da conta não os apaga: em um computador compartilhado, limpe os dados do site ao terminar.

## Para que são usados

- Prestar o serviço: abrir a conta, calcular, salvar as obras e gerar o memorial.
- Proteger as contas e o sistema contra acessos indevidos, abusos e falhas.
- Enviar o link de redefinição de senha e os códigos de acesso, quando esses recursos estiverem ativos.

Os dados não são vendidos nem usados para publicidade.

## Quem tem acesso

Você vê apenas as suas obras. Os administradores deste site veem as contas e os registros de auditoria, e quem mantém o servidor tem acesso técnico aos dados gravados. Os dados podem passar pelas empresas que mantêm o site no ar, como a de hospedagem e a de envio de e-mails, e podem ser entregues por ordem de autoridade competente.

## Por quanto tempo

- Conta e obras: enquanto a conta existir. Ao excluí-la, as obras e a logo também são apagadas.
- Registros de auditoria no banco: 90 dias, mesmo que a conta seja excluída antes.
- Cópias de segurança e registros técnicos do servidor: pelo prazo definido pelo responsável por este site. Um dado excluído pode continuar nas cópias até que sejam apagadas.

## Seus direitos

Nos termos da Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018), você pode pedir a confirmação do uso dos seus dados, acesso, correção, portabilidade e a exclusão da conta e dos dados. Faça o pedido ao responsável, pelo contato indicado nesta página. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).

## Mudanças

Quando este texto mudar, a versão indicada no início da página também muda."""

OPEN_SOURCE_PRESET = LegalPreset(
    operator_name="CalcElétrica (projeto open source, uso sem fins comerciais)",
    document="",
    terms_body=_TERMS,
    privacy_body=_PRIVACY,
)
