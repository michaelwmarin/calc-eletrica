import Link from "next/link";
import { ArrowRight, Calculator, FileText, FolderOpen, Gauge, ListChecks, Scale, SquareFunction, type LucideIcon } from "lucide-react";
import { FasesBadge, TipoBadge } from "@/components/badges";
import { Brand } from "@/components/Brand";
import { fmtNum } from "@/lib/format";

// Resultado do cálculo da obra-modelo "casa-3q" (backend/app/services/project_templates.py)
const EXEMPLO = [
  { nome: "Iluminação interna", tipo: "iluminacao", potencia: 1100, disjuntor: "1P 10 B", secao: 1.5, queda: 3.55, fases: ["T"] },
  { nome: "Iluminação externa", tipo: "iluminacao", potencia: 400, disjuntor: "1P 10 B", secao: 1.5, queda: 1.58, fases: ["S"] },
  { nome: "TUGs sala e quartos", tipo: "tug", potencia: 1500, disjuntor: "1P 16 C", secao: 2.5, queda: 3.33, fases: ["S"] },
  { nome: "TUGs bancada da cozinha", tipo: "tug", potencia: 1800, disjuntor: "1P 16 C", secao: 2.5, queda: 2.8, fases: ["T"] },
  { nome: "Máquina de lavar e TUGs", tipo: "tug", potencia: 1500, disjuntor: "1P 16 C", secao: 2.5, queda: 2.67, fases: ["R"] },
  { nome: "Chuveiro social", tipo: "tue", potencia: 5500, disjuntor: "2P 25 B", secao: 4, queda: 1.87, fases: ["R", "T"] },
  { nome: "Chuveiro suíte", tipo: "tue", potencia: 6800, disjuntor: "2P 32 B", secao: 4, queda: 2.6, fases: ["R", "S"] },
  { nome: "Forno e micro-ondas", tipo: "tue", potencia: 2800, disjuntor: "2P 16 C", secao: 2.5, queda: 1.4, fases: ["S", "T"] },
  { nome: "Split 18.000 BTU/h", tipo: "tue", potencia: 1800, disjuntor: "2P 10 C", secao: 2.5, queda: 1.23, fases: ["S", "T"] },
  { nome: "Portão e bomba d'água", tipo: "tue", potencia: 800, disjuntor: "2P 10 C", secao: 2.5, queda: 0.77, fases: ["R", "S"] },
];

const RESUMO = [
  ["Demanda", "14,91 kW"],
  ["Disjuntor geral", "3P 50 A"],
  ["Alimentador", "10 mm²"],
];

const RECURSOS: { icone: LucideIcon; titulo: string; texto: string }[] = [
  {
    icone: Calculator,
    titulo: "Circuitos terminais",
    texto: "Corrente de projeto, seção de fase e PE, disjuntor e queda de tensão. Cobre PVC 70 °C, método B1, com FCT e FCA.",
  },
  {
    icone: SquareFunction,
    titulo: "Previsão de cargas",
    texto: "Potência mínima de iluminação e quantidade de TUGs pela área e pelo perímetro do cômodo (9.5.2).",
  },
  {
    icone: Gauge,
    titulo: "Entrada e proteção geral",
    texto: "Demanda, disjuntor geral, IDR, DPS, seção do alimentador e quadro com reserva de módulos (6.5.4.7).",
  },
  {
    icone: Scale,
    titulo: "Distribuição por fase",
    texto: "Alocação dos circuitos em R, S e T, com o percentual de desequilíbrio.",
  },
  {
    icone: ListChecks,
    titulo: "Lista de materiais",
    texto: "Metragem de cabo por seção e cor, com 10% de sobra, disjuntores e dispositivos do quadro.",
  },
  {
    icone: FileText,
    titulo: "Memorial em PDF",
    texto: "Folhas A4 com quadro de cargas, diagrama, lista de materiais, logo da empresa e assinatura do RT.",
  },
];

export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-4 px-4 text-[13px] sm:px-6">
          <Brand />
          <nav className="flex items-center gap-5">
            <Link href="/diagramas" className="hidden text-ink-2 hover:text-ink sm:inline">
              Diagramas
            </Link>
            <Link href="/login" className="btn btn-sm">
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      <section className="border-b border-line bg-white">
        <div className="mx-auto grid max-w-[1400px] items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:py-16">
          <div>
            <h1 className="text-3xl font-semibold leading-[1.15] tracking-tight sm:text-[42px]">
              Dimensionamento de instalações elétricas de baixa tensão
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-2">
              Cadastre os circuitos da obra e obtenha o quadro de cargas, a proteção geral, a lista de materiais e o
              memorial de cálculo conforme a ABNT NBR 5410.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/login?mode=register" className="btn btn-primary btn-lg">
                Criar conta
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href="/dashboard" className="btn btn-lg">
                <FolderOpen size={16} aria-hidden="true" />
                Abrir minhas obras
              </Link>
            </div>
          </div>

          <figure className="min-w-0">
            <div className="panel shadow-lg">
              <div className="panel-head">
                <span className="panel-title">Quadro de cargas</span>
                <span className="text-xs text-ink-3">Casa térrea, 3 quartos, 127/220 V</span>
              </div>
              <dl className="grid grid-cols-3 divide-x divide-line border-b border-line tabular-nums">
                {RESUMO.map(([label, valor]) => (
                  <div key={label} className="px-4 py-3">
                    <dt className="text-xs text-ink-3">{label}</dt>
                    <dd className="mt-0.5 font-semibold sm:text-lg">{valor}</dd>
                  </div>
                ))}
              </dl>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Circ.</th>
                      <th className="w-full">Descrição</th>
                      <th>Tipo</th>
                      <th className="num">P (W)</th>
                      <th className="num">Disjuntor</th>
                      <th className="num">Seção (mm²)</th>
                      <th className="num">Queda (%)</th>
                      <th>Fases</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EXEMPLO.map((c, i) => (
                      <tr key={c.nome}>
                        <td className="font-medium">C{i + 1}</td>
                        <td className="whitespace-nowrap">{c.nome}</td>
                        <td>
                          <TipoBadge tipo={c.tipo} />
                        </td>
                        <td className="num">{fmtNum(c.potencia)}</td>
                        <td className="num">{c.disjuntor}</td>
                        <td className="num">{fmtNum(c.secao, 1, 1)}</td>
                        <td className="num">{fmtNum(c.queda, 2, 2)}</td>
                        <td>
                          <FasesBadge fases={c.fases} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-12 sm:px-6 lg:py-14">
        <h2 className="text-xl font-semibold tracking-tight">O que o sistema calcula</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RECURSOS.map(({ icone: Icone, titulo, texto }) => (
            <article key={titulo} className="panel p-5">
              <span className="icon-box" aria-hidden="true">
                <Icone size={17} strokeWidth={1.75} />
              </span>
              <h3 className="mt-3.5 text-[15px] font-semibold">{titulo}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">{texto}</p>
            </article>
          ))}
        </div>
        <p className="mt-6 text-xs text-ink-3">
          Os resultados não substituem a verificação do projeto por profissional habilitado nem a emissão de ART ou TRT.
        </p>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-[1400px] flex-wrap justify-between gap-3 px-4 py-5 text-xs text-ink-3 sm:px-6">
          <span>CalcElétrica</span>
          <Link href="/diagramas" className="hover:text-ink">
            Diagramas de ligação
          </Link>
        </div>
      </footer>
    </main>
  );
}
