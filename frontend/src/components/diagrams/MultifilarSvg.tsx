"use client";

import type { WiringDiagram } from "@/data/diagrams";
import { QdcRealisticSvg } from "./QdcRealisticSvg";

interface MultifilarSvgProps {
  variant: WiringDiagram["svgVariant"];
  className?: string;
  realistic?: boolean;
  title?: string;
}

const PHASE_COLORS = ["#ef4444", "#eab308", "#60a5fa"];

interface Config {
  title: string;
  detail: string;
  phases: number;
  right: string;
  tone: "slate" | "amber" | "pink" | "violet" | "green";
  dr?: boolean;
  dps?: boolean;
  secondaryN?: boolean;
  subquadro?: boolean;
}

const VARIANT_CONFIG: Record<WiringDiagram["svgVariant"], Config> = {
  d01:{title:"ENTRADA MONOFÁSICA",detail:"F + N + PE",phases:1,right:"CIRCUITOS",tone:"slate"},
  d02:{title:"ENTRADA BIFÁSICA",detail:"2F + N + PE · 127/220 V",phases:2,right:"CARGAS F1 / F2",tone:"slate"},
  d03:{title:"ENTRADA TRIFÁSICA",detail:"3F + N + PE · 127/220 V",phases:3,right:"CARGAS R / S / T",tone:"slate"},
  d04:{title:"ENTRADA TRIFÁSICA",detail:"3F + N + PE · 220/380 V",phases:3,right:"CARGAS R / S / T",tone:"slate"},
  d05:{title:"BEP / TN-S",detail:"N e PE separados",phases:1,right:"QDC",tone:"slate"},
  d06:{title:"DJ GERAL",detail:"BARRAMENTOS N / PE",phases:1,right:"DISTRIBUIÇÃO",tone:"slate"},
  d07:{title:"PENTE MONOPOLAR",detail:"Proteções monopolares",phases:1,right:"DJ TERMINAIS",tone:"slate"},
  d08:{title:"PENTE BIFÁSICO",detail:"Fases distribuídas",phases:2,right:"DJ TERMINAIS",tone:"slate"},
  d09:{title:"PENTE TRIFÁSICO",detail:"R / S / T distribuídos",phases:3,right:"DJ TERMINAIS",tone:"slate"},
  d10:{title:"SEPARAÇÃO DE CARGAS",detail:"ILUM / TUG / TUE",phases:2,right:"CIRCUITOS",tone:"slate"},
  d11:{title:"DR GERAL BIPOLAR",detail:"F + N · sensível",phases:1,right:"GRUPOS PROTEGIDOS",tone:"amber",dr:true,secondaryN:true},
  d12:{title:"DR BIPOLAR",detail:"2F 220 V",phases:2,right:"CARGA 220 V",tone:"amber",dr:true,secondaryN:true},
  d13:{title:"DR TETRAPOLAR",detail:"3F + N",phases:3,right:"GRUPOS PROTEGIDOS",tone:"amber",dr:true,secondaryN:true},
  d14:{title:"DR POR GRUPOS",detail:"N separado por grupo",phases:2,right:"GRUPO A / GRUPO B",tone:"amber",dr:true,secondaryN:true},
  d15:{title:"DDR / IDR INDIVIDUAL",detail:"Circuito dedicado",phases:1,right:"CIRCUITO",tone:"amber",dr:true,secondaryN:true},
  d16:{title:"DPS MONOFÁSICO",detail:"F/N → PE",phases:1,right:"QUADRO",tone:"pink",dps:true},
  d17:{title:"DPS BIFÁSICO",detail:"2F → PE",phases:2,right:"QUADRO",tone:"pink",dps:true},
  d18:{title:"DPS TRIFÁSICO",detail:"3F → PE",phases:3,right:"QUADRO",tone:"pink",dps:true},
  d19:{title:"DPS A MONTANTE",detail:"Coordenação com DR",phases:2,right:"DR A JUSANTE",tone:"pink",dps:true,dr:true,secondaryN:true},
  d20:{title:"DPS + RETAGUARDA",detail:"Coordenação proteções",phases:2,right:"PE / RETAGUARDA",tone:"pink",dps:true},
  d21:{title:"SUBQUADRO MONOFÁSICO",detail:"Alimentador dedicado",phases:1,right:"QDC SECUNDÁRIO",tone:"violet",subquadro:true},
  d22:{title:"SUBQUADRO BIFÁSICO",detail:"2F + N + PE",phases:2,right:"QDC SECUNDÁRIO",tone:"violet",subquadro:true},
  d23:{title:"SUBQUADRO TRIFÁSICO",detail:"3F + N + PE",phases:3,right:"QDC SECUNDÁRIO",tone:"violet",subquadro:true},
  d24:{title:"SUBQUADRO EXTERNO",detail:"DR local / edícula",phases:2,right:"DR + CARGAS",tone:"violet",subquadro:true,dr:true,secondaryN:true},
  d25:{title:"PE CONTÍNUO",detail:"Seccionamento QDC",phases:2,right:"QDC SECUNDÁRIO",tone:"violet",subquadro:true},
  d26:{title:"REFORMA: DR",detail:"Neutros separados",phases:2,right:"CARGAS EXISTENTES",tone:"green",dr:true,secondaryN:true},
  d27:{title:"REFORMA: DPS",detail:"Quadro existente",phases:2,right:"PE / QUADRO",tone:"green",dps:true},
  d28:{title:"AMPLIAÇÃO TUE",detail:"Circuito dedicado",phases:1,right:"TUE DEDICADO",tone:"green"},
  d29:{title:"QUADRO → TRILHO DIN",detail:"Migração organizada",phases:3,right:"NOVO QDC",tone:"green"},
  d30:{title:"N / PE + IDENTIFICAÇÃO",detail:"Adequação final",phases:2,right:"QUADRO ORGANIZADO",tone:"green"},
};

const TONES = {
  slate: { fill:"#172033", stroke:"#64748b", text:"#e2e8f0" },
  amber: { fill:"#451a03", stroke:"#f59e0b", text:"#fde68a" },
  pink: { fill:"#4c0519", stroke:"#fb7185", text:"#fecdd3" },
  violet: { fill:"#1e1b4b", stroke:"#818cf8", text:"#e0e7ff" },
  green: { fill:"#052e16", stroke:"#22c55e", text:"#bbf7d0" },
};

export function MultifilarSvg({ variant, className = "", realistic = false, title = "" }: MultifilarSvgProps) {
  if (realistic) return <QdcRealisticSvg variant={variant} title={title} className={className} />;
  const config = VARIANT_CONFIG[variant];
  const tone = TONES[config.tone];
  const phaseYs = Array.from({ length: config.phases }, (_, index) => 52 + index * 22);

  return (
    <svg viewBox="0 0 640 264" role="img" aria-label={`Diagrama multifilar ${variant}`} className={`w-full h-auto rounded-lg border border-slate-800 bg-slate-950 ${className}`}>
      <rect x="16" y="16" width="608" height="232" rx="10" fill="#090d16" stroke="#1e293b" />

      {phaseYs.map((y, index) => (
        <g key={`phase-${y}`}>
          <path d={`M 36 ${y} H 230`} stroke={PHASE_COLORS[index]} strokeWidth="4" fill="none" />
          <text x="36" y={y - 10} fill={PHASE_COLORS[index]} fontSize="11" fontWeight="700">
            {config.phases === 3 ? ["R","S","T"][index] : config.phases === 2 ? ["F1","F2"][index] : "F"}
          </text>
          <path d={`M 370 ${y} H 610`} stroke={PHASE_COLORS[index]} strokeWidth="3" fill="none" />
        </g>
      ))}

      <path d="M 36 154 H 230 V 188 H 610" stroke="#38bdf8" strokeWidth="3.5" fill="none" />
      <text x="36" y="142" fill="#7dd3fc" fontSize="11" fontWeight="700">N (Entrada)</text>
      <text x="410" y="178" fill="#7dd3fc" fontSize="10" fontFamily="monospace">BARRAMENTO N</text>
      <line x1="410" y1="188" x2="610" y2="188" stroke="#38bdf8" strokeWidth="5" strokeLinecap="round" />

      {config.secondaryN && (
        <>
          <text x="410" y="198" fill="#bae6fd" fontSize="9" fontFamily="monospace">N APÓS DR</text>
          <line x1="410" y1="208" x2="610" y2="208" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />
        </>
      )}

      <path d="M 36 232 H 610" stroke="#22c55e" strokeWidth="3.5" strokeDasharray="8 5" fill="none" />
      <text x="36" y="220" fill="#86efac" fontSize="11" fontWeight="700">PE (Entrada/Terra)</text>
      <text x="410" y="220" fill="#86efac" fontSize="10" fontFamily="monospace">BARRAMENTO PE</text>
      <line x1="410" y1="232" x2="610" y2="232" stroke="#22c55e" strokeWidth="5" strokeDasharray="10 6" strokeLinecap="round" />

      <rect x="230" y="34" width="140" height="104" rx="7" fill={tone.fill} stroke={tone.stroke} strokeWidth="2" />
      <text x="300" y="63" textAnchor="middle" fill={tone.text} fontSize="10.5" fontWeight="700">{config.title}</text>
      <text x="300" y="86" textAnchor="middle" fill={tone.text} fontSize="9.5">{config.detail}</text>
      {config.dr && <text x="300" y="109" textAnchor="middle" fill="#fcd34d" fontSize="9">DR / proteção diferencial</text>}
      {config.dps && <text x="300" y="109" textAnchor="middle" fill="#fda4af" fontSize="9">DPS / ligação ao PE</text>}
      {config.subquadro && <text x="300" y="109" textAnchor="middle" fill="#c4b5fd" fontSize="9">alimentador protegido</text>}
      {!config.dr && !config.dps && !config.subquadro && <text x="300" y="109" textAnchor="middle" fill="#94a3b8" fontSize="9">conforme projeto</text>}

      {config.dps && (
        <>
          <path d="M 300 138 V 232" stroke="#22c55e" strokeWidth="3" strokeDasharray="7 5" fill="none" />
          <circle cx="300" cy="232" r="4" fill="#22c55e" />
        </>
      )}

      <rect x="490" y="118" width="120" height="38" rx="6" fill="#0f172a" stroke="#475569" />
      <text x="550" y="141" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="700">{config.right}</text>
    </svg>
  );
}
