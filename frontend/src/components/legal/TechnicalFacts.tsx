import { LegalSection } from "@/components/legal/LegalSection";

// Tudo o que o sistema grava no navegador. Ao criar outro item, inclua-o aqui e atualize
// DEFAULT_LEGAL_VERSION em backend/app/core/legal.py
const COOKIES = [
  {
    nome: "session_id",
    finalidade: "Mantém você conectado depois do login. Os programas da página não conseguem lê-lo.",
    duracao: "8 horas, ou até você sair",
  },
  {
    nome: "csrf_token",
    finalidade: "Confirma que os pedidos partiram deste site, e não de outro.",
    duracao: "8 horas, ou até você sair",
  },
];

const LOCAL_STORAGE = [
  {
    nome: "calceletrica:pdf_project:…",
    finalidade: "Nome do cliente, observações e orientação da folha do memorial de cada obra, para não digitar de novo.",
    duracao: "Até você limpar os dados do site no navegador",
  },
  {
    nome: "calceletrica:pdf_rt",
    finalidade: "Nome e registro do responsável técnico, gravados só por versões antigas do sistema.",
    duracao: "Até você salvar o responsável técnico na conta ou limpar os dados do site",
  },
];

function StorageTable({ caption, rows }: { caption: string; rows: typeof COOKIES }) {
  return (
    <div className="overflow-x-auto rounded-[7px] border border-line">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th>Nome</th>
            <th className="w-full">Finalidade</th>
            <th>Duração</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.nome} className="align-top">
              <th scope="row" className="whitespace-nowrap">
                {row.nome}
              </th>
              <td className="min-w-56">{row.finalidade}</td>
              <td className="min-w-36">{row.duracao}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CookieFacts() {
  return (
    <>
      <p>O site usa só os dois cookies necessários para o login funcionar. Quem não entra em uma conta não recebe nenhum.</p>
      <StorageTable caption="Cookies utilizados" rows={COOKIES} />
      <p>
        <strong>Não há rastreadores, anúncios nem recursos carregados de outros sites.</strong> Por isso não há aviso de
        cookies: os que existem são estritamente necessários.
      </p>
    </>
  );
}

export function LocalStorageFacts() {
  return (
    <>
      <p>
        Alguns dados do memorial ficam no armazenamento local do navegador em que foram digitados. Eles passam pelo
        servidor ao gerar o PDF, mas <strong>não são gravados no banco de dados</strong>.
      </p>
      <StorageTable caption="Dados no armazenamento local" rows={LOCAL_STORAGE} />
      <p>
        <strong>Sair da conta não apaga esses dados.</strong> Em um computador compartilhado, limpe os dados do site no
        navegador ao terminar, principalmente se tiver informado o nome de um cliente.
      </p>
    </>
  );
}

/** Fatos do sistema, sempre abaixo de um texto personalizado: o painel não os altera nem os apaga. */
export function TechnicalFacts() {
  return (
    <>
      <LegalSection title="Cookies">
        <CookieFacts />
      </LegalSection>
      <LegalSection title="Dados guardados no seu navegador">
        <LocalStorageFacts />
      </LegalSection>
    </>
  );
}
