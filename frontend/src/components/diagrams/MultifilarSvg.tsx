"use client";

import type { WiringDiagram } from "@/data/diagrams";
import { FASE_COR } from "@/lib/format";
import { QdcRealisticSvg } from "./QdcRealisticSvg";

interface MultifilarSvgProps {
  variant: WiringDiagram["svgVariant"];
  className?: string;
  realistic?: boolean;
  title?: string;
}

const PHASE_COLORS = [FASE_COR.R, FASE_COR.S, FASE_COR.T];

interface Config {
  title: string;
  detail: string;
  phases: number;
  right: string;
  dr?: boolean;
  dps?: boolean;
  dpsN?: boolean;
  secondaryN?: boolean;
  subquadro?: boolean;
}

const VARIANT_CONFIG: Record<WiringDiagram["svgVariant"], Config> = {
  d01:{title:"ENTRADA MONOFÁSICA",detail:"F + N + PE",phases:1,right:"CIRCUITOS"},
  d02:{title:"ENTRADA BIFÁSICA",detail:"2F + N + PE · 127/220 V",phases:2,right:"CARGAS F1 / F2"},
  d03:{title:"ENTRADA TRIFÁSICA",detail:"3F + N + PE · 127/220 V",phases:3,right:"CARGAS R / S / T"},
  d04:{title:"ENTRADA TRIFÁSICA",detail:"3F + N + PE · 220/380 V",phases:3,right:"CARGAS R / S / T"},
  d05:{title:"BEP / TN-S",detail:"N e PE separados",phases:1,right:"QDC"},
  d06:{title:"DJ GERAL",detail:"BARRAMENTOS N / PE",phases:1,right:"DISTRIBUIÇÃO"},
  d07:{title:"PENTE MONOPOLAR",detail:"Proteções monopolares",phases:1,right:"DJ TERMINAIS"},
  d08:{title:"PENTE BIFÁSICO",detail:"Fases distribuídas",phases:2,right:"DJ TERMINAIS"},
  d09:{title:"PENTE TRIFÁSICO",detail:"R / S / T distribuídos",phases:3,right:"DJ TERMINAIS"},
  d10:{title:"SEPARAÇÃO DE CARGAS",detail:"ILUM / TUG / TUE",phases:2,right:"CIRCUITOS"},
  d11:{title:"DR GERAL BIPOLAR",detail:"F + N · 30 mA",phases:1,right:"GRUPOS PROTEGIDOS",dr:true,secondaryN:true},
  d12:{title:"DR BIPOLAR",detail:"2F 220 V",phases:2,right:"CARGA 220 V",dr:true},
  d13:{title:"DR TETRAPOLAR",detail:"3F + N",phases:3,right:"GRUPOS PROTEGIDOS",dr:true,secondaryN:true},
  d14:{title:"DR POR GRUPOS",detail:"N separado por grupo",phases:2,right:"GRUPO A / GRUPO B",dr:true,secondaryN:true},
  d15:{title:"DDR / IDR INDIVIDUAL",detail:"Circuito dedicado",phases:1,right:"CIRCUITO",dr:true,secondaryN:true},
  d16:{title:"DPS MONOFÁSICO",detail:"F para PE",phases:1,right:"QUADRO",dps:true},
  d17:{title:"DPS BIFÁSICO",detail:"2F para PE",phases:2,right:"QUADRO",dps:true},
  d18:{title:"DPS TRIFÁSICO",detail:"3F + N para PE",phases:3,right:"QUADRO",dps:true,dpsN:true},
  d19:{title:"DPS A MONTANTE",detail:"Coordenação com DR",phases:2,right:"DR A JUSANTE",dps:true,dpsN:true,dr:true,secondaryN:true},
  d20:{title:"DPS + RETAGUARDA",detail:"Proteção de retaguarda",phases:2,right:"PE / RETAGUARDA",dps:true},
  d21:{title:"SUBQUADRO MONOFÁSICO",detail:"F + N + PE",phases:1,right:"QDC SECUNDÁRIO",subquadro:true},
  d22:{title:"SUBQUADRO BIFÁSICO",detail:"2F + N + PE",phases:2,right:"QDC SECUNDÁRIO",subquadro:true},
  d23:{title:"SUBQUADRO TRIFÁSICO",detail:"3F + N + PE",phases:3,right:"QDC SECUNDÁRIO",subquadro:true},
  d24:{title:"SUBQUADRO EXTERNO",detail:"DR local / edícula",phases:2,right:"DR + CARGAS",subquadro:true,dr:true,secondaryN:true},
  d25:{title:"PE CONTÍNUO",detail:"Seccionamento QDC",phases:2,right:"QDC SECUNDÁRIO",subquadro:true},
  d26:{title:"REFORMA: DR",detail:"Neutros separados",phases:2,right:"CARGAS EXISTENTES",dr:true,secondaryN:true},
  d27:{title:"REFORMA: DPS",detail:"Quadro existente",phases:2,right:"PE / QUADRO",dps:true},
  d28:{title:"AMPLIAÇÃO TUE",detail:"Circuito dedicado",phases:1,right:"TUE DEDICADO"},
  d29:{title:"TROCA PARA TRILHO DIN",detail:"Troca do quadro",phases:3,right:"NOVO QDC"},
  d30:{title:"N / PE + IDENTIFICAÇÃO",detail:"Adequação final",phases:2,right:"CIRCUITOS"},
};

export function MultifilarSvg({ variant, className = "", realistic = false, title = "" }: MultifilarSvgProps) {
  if (realistic) return <QdcRealisticSvg variant={variant} title={title} className={className} />;
  const config = VARIANT_CONFIG[variant];
  // O DPS fica em derivação, abaixo das fases
  const caixa = config.dps ? { y: 82, textos: [98, 113, 128] } : { y: 34, textos: [63, 86, 109] };
  const nota = config.dps
    ? "em paralelo com a carga"
    : config.subquadro
      ? "alimentador protegido"
      : config.dr
        ? "proteção diferencial"
        : "conforme projeto";
  const phaseYs = Array.from({ length: config.phases }, (_, index) => config.dps ? 30 + index * 16 : 52 + index * 22);

  return (
    <svg viewBox="0 0 640 264" role="img" aria-label={`Esquema multifilar: ${title || config.title}`} className={`h-auto w-full rounded-md border border-line bg-white ${className}`}>
      {phaseYs.map((y, index) => (
        <g key={`phase-${y}`}>
          <path d={`M 36 ${y} H ${config.dps ? 610 : 230}`} stroke={PHASE_COLORS[index]} strokeWidth="4" fill="none" />
          <text x="14" y={y + 4} fill={PHASE_COLORS[index]} fontSize="11" fontWeight="700">
            {config.phases === 3 ? ["R","S","T"][index] : config.phases === 2 ? ["F1","F2"][index] : "F"}
          </text>
          {config.dps ? (
            <>
              <path d={`M ${280 + index * 20} ${y} V 82`} stroke={PHASE_COLORS[index]} strokeWidth="3" fill="none" />
              <circle cx={280 + index * 20} cy={y} r="4" fill={PHASE_COLORS[index]} />
            </>
          ) : (
            <path d={`M 370 ${y} H 610`} stroke={PHASE_COLORS[index]} strokeWidth="4" fill="none" />
          )}
        </g>
      ))}

      <path d="M 36 154 H 230 V 188 H 610" stroke="#0284c7" strokeWidth="3.5" fill="none" />
      <text x="36" y="142" fill="#075985" fontSize="11" fontWeight="700">N (Entrada)</text>
      <text x="410" y="178" fill="#075985" fontSize="10">BARRAMENTO N</text>
      <line x1="410" y1="188" x2="610" y2="188" stroke="#0284c7" strokeWidth="5" strokeLinecap="round" />

      {config.secondaryN && (
        <>
          <text x="402" y="211" textAnchor="end" fill="#075985" fontSize="10">N APÓS DR</text>
          <line x1="410" y1="208" x2="610" y2="208" stroke="#0284c7" strokeWidth="4" strokeLinecap="round" />
        </>
      )}

      <path d="M 36 232 H 610" stroke="#16a34a" strokeWidth="3.5" strokeDasharray="8 5" fill="none" />
      <text x="36" y="220" fill="#166534" fontSize="11" fontWeight="700">PE (Entrada)</text>
      <text x="410" y="248" fill="#166534" fontSize="10">BARRAMENTO PE</text>
      <line x1="410" y1="232" x2="610" y2="232" stroke="#16a34a" strokeWidth="5" strokeDasharray="10 6" strokeLinecap="round" />

      <rect x="230" y={caixa.y} width="140" height={138 - caixa.y} rx="3" fill="#ffffff" stroke="#334155" strokeWidth="1.5" />
      <text x="300" y={caixa.textos[0]} textAnchor="middle" fill="#0f172a" fontSize="9.2" fontWeight="700">{config.title}</text>
      <text x="300" y={caixa.textos[1]} textAnchor="middle" fill="#0f172a" fontSize="9.5">{config.detail}</text>
      <text x="300" y={caixa.textos[2]} textAnchor="middle" fill="#475569" fontSize="9">{nota}</text>

      {config.dps && (
        <>
          <path d="M 300 138 V 232" stroke="#16a34a" strokeWidth="3" strokeDasharray="7 5" fill="none" />
          <circle cx="300" cy="232" r="4" fill="#16a34a" />
          {config.dpsN && (
            <>
              <path d="M 340 138 V 188" stroke="#0284c7" strokeWidth="3" fill="none" />
              <circle cx="340" cy="188" r="4" fill="#0284c7" />
            </>
          )}
        </>
      )}

      <rect x="490" y="118" width="120" height="38" rx="2" fill="#ffffff" stroke="#334155" />
      <text x="550" y="141" textAnchor="middle" fill="#334155" fontSize="9.5" fontWeight="700">{config.right}</text>
    </svg>
  );
}
