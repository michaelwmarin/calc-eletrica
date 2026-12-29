import type { Metadata } from "next";
import { LegalContact, LegalPage } from "@/components/legal/LegalPage";
import { LegalSection } from "@/components/legal/LegalSection";
import { CookieFacts } from "@/components/legal/TechnicalFacts";

export const metadata: Metadata = { title: "Termos de Uso e Cookies" };

// Ao mudar este texto, atualize DEFAULT_LEGAL_VERSION em backend/app/core/legal.py
export default function TermsPage() {
  return (
    <LegalPage
      body="terms_body"
      title="Termos de Uso e Cookies"
      intro="As regras para usar o CalcElétrica, os limites dos cálculos e os cookies que o site utiliza."
    >
      <LegalSection title="Os resultados precisam de verificação">
        <p>
          Os cálculos seguem critérios da ABNT NBR 5410 e dependem dos dados informados. Eles{" "}
          <strong>não substituem o projeto nem a verificação por profissional habilitado</strong>, e não dispensam a
          emissão de ART ou TRT. Instalação elétrica malfeita causa choque e incêndio: não execute nada só com base neste
          sistema.
        </p>
      </LegalSection>

      <LegalSection title="Uso do sistema">
        <ul>
          <li>Use o sistema para fins lícitos e só com dados que você pode informar.</li>
          <li>Ao incluir dados de um cliente, você responde por ter autorização para isso.</li>
          <li>Não tente acessar contas ou obras de outras pessoas, contornar limites nem prejudicar o serviço.</li>
          <li>As obras e os textos que você cadastra continuam sendo seus.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Sua conta">
        <ul>
          <li>Informe dados verdadeiros e não compartilhe a senha.</li>
          <li>Se estiver disponível, ative a verificação em duas etapas em Minha conta.</li>
          <li>Se suspeitar de acesso indevido, troque a senha e avise o responsável por este site.</li>
          <li>O responsável pode desativar contas que descumpram estes termos ou ponham o serviço em risco.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Disponibilidade e responsabilidade">
        <p>
          O serviço pode passar por manutenção, mudar ou ficar fora do ar. Guarde uma cópia em PDF dos memoriais
          importantes para você. Nada nestes termos afasta direitos garantidos por lei, como os do consumidor.
        </p>
      </LegalSection>

      <LegalSection title="Cookies">
        <CookieFacts />
      </LegalSection>

      <LegalSection title="Mudanças e contato">
        <p>
          Quando estes termos mudarem, a versão indicada no início da página também muda. Quem se cadastra pelo site tem
          a data e a versão do aceite registradas.
        </p>
        <LegalContact />
      </LegalSection>
    </LegalPage>
  );
}
