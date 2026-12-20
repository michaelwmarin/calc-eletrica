"use client";

function fmtNum(val: number, maxFrac = 1, minFrac = 0): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(val);
}

const FASE_COR: Record<string, { bar: string; dot: string }> = {
  R: { bar: "bg-red-500", dot: "bg-red-500" },
  S: { bar: "bg-amber-500", dot: "bg-amber-500" },
  T: { bar: "bg-indigo-500", dot: "bg-indigo-500" },
};

export function PhaseBalanceBar({
  cargaPorFase,
  desequilibrioPct,
  status,
}: {
  cargaPorFase: Record<string, number>;
  desequilibrioPct: number;
  status: string;
}) {
  const entries = Object.entries(cargaPorFase);
  const valores = entries.map(([, v]) => v);
  const maxW = valores.length > 0 ? Math.max(...valores, 0) : 0;
  const totalW = valores.reduce((acc, v) => acc + v, 0);
  const isOk = status.toUpperCase().includes("OK");

  const badgeClass = isOk
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
    : "border-amber-500/30 bg-amber-500/10 text-amber-300";

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/70 text-slate-300">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="3" x2="12" y2="21" />
              <path d="M5 7h14" />
              <path d="M5 7l-3 7h6l-3-7z" />
              <path d="M19 7l-3 7h6l-3-7z" />
              <line x1="8" y1="21" x2="16" y2="21" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Equilíbrio de Fases</h3>
            <p className="text-[11px] text-slate-400">
              {totalW > 0
                ? "Carga total alocada: " + fmtNum(totalW, 0, 0) + " W"
                : "Sem cargas distribuídas ainda"}
            </p>
          </div>
        </div>

        <span
          className={
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold " +
            badgeClass
          }
        >
          <span
            className={
              "h-1.5 w-1.5 rounded-full " + (isOk ? "bg-emerald-400" : "bg-amber-400")
            }
          />
          {status} • Desequilíbrio {fmtNum(desequilibrioPct, 1, 0)}%
        </span>
      </div>

      {entries.length > 0 ? (
        <div className="space-y-3">
          {entries.map(([fase, watts]) => {
            const cor = FASE_COR[fase] ?? { bar: "bg-blue-500", dot: "bg-blue-500" };
            const larguraPct = maxW > 0 ? Math.max(0, Math.min(100, (watts / maxW) * 100)) : 0;
            const sharePct = totalW > 0 ? (watts / totalW) * 100 : 0;
            return (
              <div key={fase}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-200">
                    <span className={"h-2 w-2 rounded-full " + cor.dot} />
                    Fase {fase}
                  </span>
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    {totalW > 0 && (
                      <span className="text-[11px] text-slate-500">
                        {fmtNum(sharePct, 0, 0)}%
                      </span>
                    )}
                    <span className="font-semibold text-slate-100">
                      {fmtNum(watts, 0, 0)} W
                    </span>
                  </div>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-800/90">
                  <div
                    className={"h-full rounded-full transition-all duration-300 " + cor.bar}
                    style={{ width: larguraPct + "%" }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-800 px-3 py-2.5 text-xs text-slate-500">
          Cadastre circuitos para visualizar a distribuição entre fases.
        </p>
      )}
    </div>
  );
}

export default PhaseBalanceBar;
