import Link from "next/link";

const FEATURES = [
  {
    title: "Dimensionamento NBR 5410",
    desc: "Corrente de projeto, cabo (mm²), condutor PE, disjuntor e queda de tensão em método B1.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    ),
    tone: "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
  },
  {
    title: "Equilíbrio de fases R / S / T",
    desc: "Distribuição automática entre fases com alerta visual de desequilíbrio e carga por barra.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="12" y1="3" x2="12" y2="21" />
        <path d="M5 7h14" />
        <path d="M5 7l-3 7h6l-3-7z" />
        <path d="M19 7l-3 7h6l-3-7z" />
      </svg>
    ),
    tone: "border-indigo-500/25 bg-indigo-500/10 text-indigo-400",
  },
  {
    title: "Lista de materiais por cor",
    desc: "Metragem separada para fase, neutro azul e terra verde-amarelo com sobra técnica e disjuntores.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
        <rect x="9" y="3" width="6" height="4" rx="1" />
        <line x1="9" y1="12" x2="15" y2="12" />
        <line x1="9" y1="16" x2="13" y2="16" />
      </svg>
    ),
    tone: "border-blue-500/25 bg-blue-500/10 text-blue-400",
  },
  {
    title: "Diagrama dinâmico do QDC",
    desc: "Disposição automática em trilhos DIN com disjuntor geral, IDR, DPS e reserva técnica.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <line x1="7" y1="9" x2="17" y2="9" />
        <line x1="7" y1="15" x2="17" y2="15" />
      </svg>
    ),
    tone: "border-amber-500/25 bg-amber-500/10 text-amber-400",
  },
  {
    title: "Relatório técnico em PDF",
    desc: "Exportação A4 pronta para cliente e impressão com sua logo, RT/CREA e QDC em paisagem.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="17" x2="13" y2="17" />
      </svg>
    ),
    tone: "border-sky-500/25 bg-sky-500/10 text-sky-400",
  },
  {
    title: "Pronto para celular e PC",
    desc: "Interface responsiva para ajustar circuitos no canteiro de obras ou revisar no escritório.",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
        <line x1="12" y1="18" x2="12.01" y2="18" />
      </svg>
    ),
    tone: "border-slate-700 bg-slate-800/80 text-slate-300",
  },
];

const PREVIEW_MODULES = [
  { code: "DG", amp: "63A", color: "bg-slate-600", span: "col-span-3" },
  { code: "DPS", amp: "275V", color: "bg-emerald-500", span: "col-span-2" },
  { code: "IDR", amp: "63A", color: "bg-sky-500", span: "col-span-2" },
  { code: "C1", amp: "10A", color: "bg-blue-500", span: "col-span-1" },
  { code: "C2", amp: "20A", color: "bg-amber-500", span: "col-span-1" },
  { code: "C3", amp: "40A", color: "bg-indigo-500", span: "col-span-2" },
  { code: "RES", amp: "—", color: "bg-slate-800 border border-dashed border-slate-700", span: "col-span-1" },
];

export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-white">CalcElétrica</span>
              <span className="hidden rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300 sm:inline">
                NBR 5410
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex h-[36px] items-center rounded-lg border border-slate-700 bg-slate-900/95 px-3.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
            >
              Entrar
            </Link>
            <Link
              href="/login?mode=register"
              className="inline-flex h-[36px] items-center rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              Criar conta
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1 text-[11px] font-medium text-blue-300">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
            Feito para eletricistas • Padrão ABNT NBR 5410
          </span>

          <h1 className="mt-6 text-3xl font-bold tracking-tight text-white sm:text-5xl sm:leading-[1.1]">
            Dimensione <span className="text-blue-400">circuitos elétricos</span>, gere a{" "}
            <span className="text-blue-400">lista de materiais</span> e monte o{" "}
            <span className="text-blue-400">relatório do QDC</span> em poucos cliques
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Centralize cálculos de cabos, disjuntores, equilíbrio de fases, diagrama em trilho DIN e memorial em PDF com a sua logo — sem planilhas espalhadas.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login?mode=register"
              className="inline-flex h-[42px] items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-500"
            >
              Começar projeto agora
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-[42px] items-center rounded-lg border border-slate-700 bg-slate-900/95 px-5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
            >
              Abrir painel
            </Link>
          </div>
        </div>

        {/* Prévia visual ilustrativa no mesmo padrão das telas internas */}
        <div className="mx-auto mt-12 max-w-4xl rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-2xl shadow-black/30">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
              <span className="text-xs font-semibold text-white">Residência Exemplo — QDC Principal</span>
              <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
                Trifásico • 220V
              </span>
            </div>
            <span className="text-[10.5px] text-slate-500">Prévia ilustrativa</span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Demanda</p>
              <p className="mt-1 font-mono text-lg font-bold text-blue-300 tabular-nums">14,8 kW</p>
              <p className="text-[11px] text-slate-500">Disjuntor geral 3P 63A</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Equilíbrio</p>
              <p className="mt-1 font-mono text-lg font-bold text-emerald-300 tabular-nums">3,2%</p>
              <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div className="w-1/3 bg-blue-500" />
                <div className="w-1/3 bg-amber-500" />
                <div className="w-1/3 bg-indigo-500" />
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Saída técnica</p>
              <p className="mt-1 font-mono text-lg font-bold text-white tabular-nums">QDC 24 DIN</p>
              <p className="text-[11px] text-slate-500">PDF A4 + logo personalizada</p>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="mb-2 flex items-center justify-between text-[10.5px] text-slate-400">
              <span>Trilho DIN 1 (12 módulos)</span>
              <span className="font-mono text-slate-500">DG • DPS • IDR • Circuitos • Reserva</span>
            </div>
            <div className="grid grid-cols-12 gap-1.5">
              {PREVIEW_MODULES.map((m) => (
                <div
                  key={m.code}
                  className={`${m.span} overflow-hidden rounded-md border border-slate-800 bg-slate-900`}
                >
                  <div className={`${m.color} py-0.5 text-center font-mono text-[9px] font-bold text-white`}>
                    {m.code}
                  </div>
                  <div className="py-1.5 text-center font-mono text-[9px] text-slate-300 tabular-nums">
                    {m.amp}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recursos */}
        <div className="mt-14">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">Recursos integrados</h2>
              <p className="text-xs text-slate-400">Do cadastro de cômodos ao PDF pronto para entrega ao cliente.</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/15 transition hover:border-slate-700"
              >
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg border ${f.tone}`}>
                  {f.icon}
                </div>
                <h3 className="mt-3.5 text-sm font-semibold text-white">{f.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 bg-slate-950/90">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-slate-500 sm:px-6">
          <span>CalcElétrica • Referência técnica ABNT NBR 5410</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="transition hover:text-slate-300">Entrar</Link>
            <Link href="/login?mode=register" className="transition hover:text-slate-300">Criar conta</Link>
            <Link href="/dashboard" className="transition hover:text-slate-300">Painel</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
