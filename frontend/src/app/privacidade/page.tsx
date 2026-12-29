import type { Metadata } from "next";
import { LegalContact, LegalPage } from "@/components/legal/LegalPage";
import { LegalSection } from "@/components/legal/LegalSection";
import { LocalStorageFacts } from "@/components/legal/TechnicalFacts";

export const metadata: Metadata = { title: "Política de Privacidade" };

// Ao mudar este texto, atualize DEFAULT_LEGAL_VERSION em backend/app/core/legal.py
export default function PrivacyPage() {
  return (
    <LegalPage
      body="privacy_body"
      title="Política de Privacidade"
      intro="Quais dados o CalcElétrica guarda, para que servem, por quanto tempo ficam guardados e como pedir acesso, correção ou exclusão."
    >
      <LegalSection title="Responsável e contato">
        <LegalContact />
        <p>
          O CalcElétrica, módulo da suíte CalcObra, é um programa de código aberto. Quem responde pelos dados é o
          responsável por este site, e não os autores do programa.
        </p>
      </LegalSection>

      <LegalSection title="Dados guardados no servidor">
        <ul>
          <li>
            <strong>Conta:</strong> nome, e-mail, perfil de acesso e data de criação. No cadastro feito pela própria
            pessoa, também a data e a versão dos termos aceitos.
          </li>
          <li>
            <strong>Senha:</strong> só o resultado de uma função irreversível (Argon2id). Ninguém consegue ler a senha,
            nem o administrador.
          </li>
          <li>
            <strong>Verificação em duas etapas:</strong> se você a ativar, a chave que confere os códigos, guardada com
            criptografia.
          </li>
          <li>
            <strong>Obras:</strong> nome, características da instalação e circuitos que você salvar.
          </li>
          <li>
            <strong>Responsável técnico e logo:</strong> se você preencher, o nome, o registro profissional e a imagem
            usados no memorial.
          </li>
          <li>
            <strong>Registros de auditoria:</strong> data, endereço IP e ação, como entrar, errar a senha ou exportar um
            memorial. Não incluem senhas nem códigos.
          </li>
          <li>
            <strong>Controle de tentativas:</strong> contagens temporárias por conta e por rede, para barrar tentativas
            de adivinhar senhas.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Dados guardados no seu navegador">
        <LocalStorageFacts />
      </LegalSection>

      <LegalSection title="Para que os dados são usados">
        <ul>
          <li>Prestar o serviço: abrir a conta, calcular, salvar as obras e gerar o memorial.</li>
          <li>Proteger as contas e o sistema: identificar acessos indevidos, abusos e falhas.</li>
          <li>Enviar o link de redefinição de senha e os códigos de acesso, quando esses recursos estiverem ativos.</li>
          <li>Cumprir obrigações legais, quando houver.</li>
        </ul>
        <p>Os dados não são usados para publicidade nem para decisões automatizadas sobre você.</p>
      </LegalSection>

      <LegalSection title="Quem tem acesso">
        <p>
          Você vê apenas as suas obras. Os administradores deste site veem as contas, a quantidade de obras de cada uma e
          os registros de auditoria. Quem mantém o servidor tem acesso técnico aos dados gravados nele.
        </p>
        <p>
          Os dados podem passar por empresas contratadas pelo responsável para manter o site no ar, como a de hospedagem
          e a que entrega e-mails ou códigos de acesso, que recebe o seu nome e o seu e-mail. Também podem ser entregues
          por ordem de autoridade competente.
        </p>
        <p>
          <strong>Não há ferramentas de análise de audiência, anúncios nem venda de dados.</strong> As páginas também não
          carregam fontes, imagens ou programas de outros sites.
        </p>
      </LegalSection>

      <LegalSection title="Por quanto tempo ficam guardados">
        <ul>
          <li>
            <strong>Conta e obras:</strong> enquanto a conta existir. Ao excluí-la, as obras e a logo também são apagadas.
          </li>
          <li>
            <strong>Sessão:</strong> 8 horas, ou até você sair.
          </li>
          <li>
            <strong>Link de redefinição de senha:</strong> 30 minutos na configuração padrão, e uma única vez.
          </li>
          <li>
            <strong>Registros de auditoria:</strong> 90 dias no banco de dados, mesmo que a conta seja excluída antes.
          </li>
          <li>
            <strong>Controle de tentativas:</strong> até 1 hora na configuração padrão. As redes de onde você entrou são
            lembradas por 30 dias, para que os erros de outra pessoa não bloqueiem o seu acesso.
          </li>
          <li>
            <strong>Registros técnicos do servidor:</strong> pelo prazo definido pelo responsável por este site.
          </li>
          <li>
            <strong>Cópias de segurança:</strong> 14 dias na configuração padrão. Um dado excluído pode continuar nelas
            até que sejam apagadas.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Seus direitos">
        <p>
          Nos termos da Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018), você pode pedir a confirmação do uso
          dos seus dados, acesso, correção, portabilidade e a exclusão da conta e dos dados.
        </p>
        <p>
          Faça o pedido ao responsável, pelo contato no início desta página. Ele pode pedir uma confirmação de
          identidade. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </LegalSection>

      <LegalSection title="Mudanças nesta política">
        <p>Quando este texto mudar, a versão indicada no início da página também muda.</p>
      </LegalSection>
    </LegalPage>
  );
}
