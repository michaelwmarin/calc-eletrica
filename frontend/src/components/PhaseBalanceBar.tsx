import { FASE_COR, fmtNum } from "@/lib/format";

const SITUACAO: Record<string, string> = {
  OK: "dentro de 10%",
  "ATENÇÃO": "acima de 10%",
  AJUSTAR: "acima de 20%, redistribuir cargas",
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
  const maxW = Math.max(...valores, 0);
  const totalW = valores.reduce((acc, v) => acc + v, 0);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Distribuição por fase</h2>
        {totalW > 0 && entries.length > 1 && (
          <p className={"text-xs tabular-nums " + (status === "OK" ? "text-ink-2" : "font-medium text-warn")}>
            Desequilíbrio de {fmtNum(desequilibrioPct, 2, 2)}%, {SITUACAO[status] ?? status}
          </p>
        )}
      </div>
      {totalW > 0 ? (
        <div className="space-y-2 p-4 text-[13px] tabular-nums">
          {entries.map(([fase, watts]) => (
            <div key={fase} className="grid grid-cols-[1.5rem_1fr_5rem_3.5rem] items-center gap-3">
              <span className="font-medium">{fase}</span>
              <div className="h-2.5 bg-subtle">
                <div className="h-full" style={{ width: `${(watts / maxW) * 100}%`, backgroundColor: FASE_COR[fase] }} />
              </div>
              <span className="text-right">{fmtNum(watts)} W</span>
              <span className="text-right text-ink-3">{fmtNum((watts / totalW) * 100, 1, 1)}%</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="p-4 text-[13px] text-ink-3">Sem cargas distribuídas.</p>
      )}
    </section>
  );
}
