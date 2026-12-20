"use client";

import type { WiringDiagram } from "@/data/diagrams";

interface MultifilarSvgProps {
  variant: WiringDiagram["svgVariant"];
  className?: string;
}

const PHASE_COLORS = ["#ef4444", "#eab308", "#60a5fa"];

const VARIANT_CONFIG: Record<
  WiringDiagram["svgVariant"],
  { title: string; detail: string; phases: number; tone: "slate" | "amber" | "pink" | "violet" | "green"; right: string }
> = {
  "mono-fnpe": { title: "DJ GERAL", detail: "F + N + PE", phases: 1, tone: "slate", right: "CIRCUITOS" },
  "bi-fnpe": { title: "DJ BIFÁSICO", detail: "2F + N + PE", phases: 2, tone: "slate", right: "CARGAS F1 / F2" },
  "tri-fnpe": { title: "DJ TRIFÁSICO", detail: "3F + N + PE", phases: 3, tone: "slate", right: "CARGAS R / S / T" },
  "geral-barramentos": { title: "GERAL + BARRAS", detail: "N / PE separados", phases: 1, tone: "slate", right: "DISTRIBUIÇÃO" },
  "pente-bifasico": { title: "PENTE 2F", detail: "Pólos distribuídos", phases: 2, tone: "slate", right: "DJ TERMINAIS" },
  "pente-trifasico": { title: "PENTE 3F", detail: "R / S / T", phases: 3, tone: "slate", right: "DJ TERMINAIS" },
  "dr-bipolar": { title: "IDR BIPOLAR", detail: "F + N · 30 mA", phases: 1, tone: "amber", right: "GRUPOS DR" },
  "dr-tetrapolar": { title: "IDR TETRAPOLAR", detail: "3F + N · 30 mA", phases: 3, tone: "amber", right: "GRUPOS DR" },
  "dr-grupos": { title: "DR POR GRUPOS", detail: "Neutros separados", phases: 2, tone: "amber", right: "GRUPO A / B" },
  "dr-individual": { title: "DR INDIVIDUAL", detail: "Circuito dedicado", phases: 1, tone: "amber", right: "CIRCUITO" },
  "dps-mono": { title: "DPS MONOFÁSICO", detail: "F/N → PE", phases: 1, tone: "pink", right: "QUADRO" },
  "dps-bi": { title: "DPS BIFÁSICO", detail: "2F → PE", phases: 2, tone: "pink", right: "QUADRO" },
  "dps-tri": { title: "DPS + DR", detail: "3F + N → PE", phases: 3, tone: "pink", right: "DISTRIBUIÇÃO" },
  "subquadro": { title: "DJ ALIMENTADOR", detail: "QDC secundário", phases: 1, tone: "violet", right: "QDC SECUNDÁRIO" },
  "reforma-dr-dps": { title: "DR + DPS", detail: "Quadro existente", phases: 2, tone: "green", right: "CARGAS REFORMADAS" },
  "reforma-circuitos": { title: "AMPLIAÇÃO", detail: "Proteção dedicada", phases: 2, tone: "slate", right: "NOVOS CIRCUITOS" },
};

const TONES = {
  slate: { fill: "#172033", stroke: "#64748b", text: "#e2e8f0" },
  amber: { fill: "#451a03", stroke: "#f59e0b", text: "#fde68a" },
  pink: { fill: "#4c0519", stroke: "#fb7185", text: "#fecdd3" },
  violet: { fill: "#1e1b4b", stroke: "#818cf8", text: "#e0e7ff" },
  green: { fill: "#052e16", stroke: "#22c55e", text: "#bbf7d0" },
};

export function MultifilarSvg({ variant, className = "" }: MultifilarSvgProps) {
  const config = VARIANT_CONFIG[variant];
  const tone = TONES[config.tone];
  const phaseYs = Array.from({ length: config.phases }, (_, index) => 52 + index * 22);

  return (
    <svg
      viewBox="0 0 640 264"
      role="img"
      aria-label={`Diagrama multifilar ${variant}`}
      className={`w-full h-auto rounded-lg border border-slate-800 bg-slate-950 ${className}`}
    >
      <rect x="16" y="16" width="608" height="232" rx="10" fill="#090d16" stroke="#1e293b" />

      {phaseYs.map((y, index) => (
        <g key={`phase-${y}`}>
          <path d={`M 36 ${y} H 230`} stroke={PHASE_COLORS[index]} strokeWidth="4" fill="none" />
          <text x="36" y={y - 10} fill={PHASE_COLORS[index]} fontSize="11" fontWeight="700">
            {config.phases === 3 ? ["R", "S", "T"][index] : config.phases === 2 ? ["F1", "F2"][index] : "F"}
          </text>
          <path d={`M 370 ${y} H 610`} stroke={PHASE_COLORS[index]} strokeWidth="3" fill="none" />
        </g>
      ))}

      <path d="M 36 154 H 230 V 188 H 610" stroke="#38bdf8" strokeWidth="3.5" fill="none" />
      <text x="36" y="142" fill="#7dd3fc" fontSize="11" fontWeight="700">N (Entrada)</text>
      <text x="410" y="178" fill="#7dd3fc" fontSize="10" fontFamily="monospace">BARRAMENTO N</text>
      <line x1="410" y1="188" x2="610" y2="188" stroke="#38bdf8" strokeWidth="5" strokeLinecap="round" />

      <path d="M 36 232 H 610" stroke="#22c55e" strokeWidth="3.5" strokeDasharray="8 5" fill="none" />
      <text x="36" y="220" fill="#86efac" fontSize="11" fontWeight="700">PE (Entrada/Terra)</text>
      <text x="410" y="220" fill="#86efac" fontSize="10" fontFamily="monospace">BARRAMENTO PE</text>
      <line x1="410" y1="232" x2="610" y2="232" stroke="#22c55e" strokeWidth="5" strokeDasharray="10 6" strokeLinecap="round" />

      <rect x="230" y="34" width="140" height="104" rx="7" fill={tone.fill} stroke={tone.stroke} strokeWidth="2" />
      <text x="300" y="69" textAnchor="middle" fill={tone.text} fontSize="11" fontWeight="700">
        {config.title}
      </text>
      <text x="300" y="91" textAnchor="middle" fill={tone.text} fontSize="9.5">
        {config.detail}
      </text>
      <text x="300" y="119" textAnchor="middle" fill="#94a3b8" fontSize="9">
        conforme projeto
      </text>

      {(["dps-mono", "dps-bi", "dps-tri", "reforma-dr-dps"].includes(variant)) && (
        <>
          <path d="M 300 138 V 232" stroke="#22c55e" strokeWidth="3" strokeDasharray="7 5" fill="none" />
          <circle cx="300" cy="232" r="4" fill="#22c55e" />
        </>
      )}

      <rect x="490" y="118" width="120" height="38" rx="6" fill="#0f172a" stroke="#475569" />
      <text x="550" y="141" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="700">
        {config.right}
      </text>
    </svg>
  );
}
