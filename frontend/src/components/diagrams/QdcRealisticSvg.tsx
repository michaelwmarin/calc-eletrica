"use client";

import type { WiringDiagram } from "@/data/diagrams";
import { QDC_SPECS } from "./qdcSpecs";
import { BrassBusbar, CalloutBadge, CombBusbar, DinBreaker, DinDps, DinDr, QdcChassis, WirePath } from "./qdcPrimitives";

export function QdcRealisticSvg({ variant, title, className="" }: { variant: WiringDiagram["svgVariant"]; title:string; className?:string }) {
  const spec = QDC_SPECS[variant];
  const dpsPoles = spec.dps==="none" ? 0 : spec.dps==="1P" ? 1 : spec.dps==="2P" ? 2 : spec.dps==="3P" ? 3 : 4;
  const drPoles = spec.dr==="4P" ? 4 : spec.dr==="none" ? 0 : 2;
  const upperStart = 190;
  const dpsX = spec.dps==="none" ? 0 : upperStart;
  const drX = spec.dr==="none" ? 0 : upperStart + (spec.dps==="none" ? 0 : dpsPoles*18+16);
  const generalX = spec.dr==="none" ? upperStart + (spec.dps==="none" ? 0 : dpsPoles*18+16) : drX + drPoles*18+16;

  return (
    <svg viewBox="0 0 760 620" role="img" aria-label={`Montagem realista do quadro ${title}`} className={`w-full h-auto rounded-lg ${className}`}>
      <QdcChassis>
        {spec.dps !== "none" && <DinDps x={dpsX} y={108} poles={dpsPoles} />}
        {spec.dr !== "none" && <DinDr x={drX} y={108} poles={drPoles} />}
        {spec.dr==="none" && spec.dps==="none" && <CalloutBadge x={92} y={76} text="Disjuntor Geral" targetX={generalX+10} targetY={150} />}
        <DinBreaker x={generalX} y={108} poles={spec.generalPoles} label={`${spec.generalRating} Curva C`} />

        {spec.comb !== "none" && <CombBusbar x={88} y={376} phases={spec.comb==="mono"?1:spec.comb==="bi"?2:3} />}
        {spec.circuits.map((c,index)=>{
          const x=100+index*72;
          return <DinBreaker key={c.label} x={x} y={300} poles={1} label={c.label} />;
        })}
        {spec.subquadro && <DinBreaker x={385} y={300} poles={spec.phases} label="C32 ALIMENTADOR" />}
        {spec.tue && <DinBreaker x={385} y={300} poles={1} label="C32 TUE" />}

        <BrassBusbar x={585} y={205} height={245} side="PE" />
        <BrassBusbar x={650} y={205} height={245} side="N" postDr={spec.dr !== "none"} />
        {spec.dr !== "none" && spec.dr !== "individual" && <text x="620" y="472" fontSize="8" fill="#0369a1" fontWeight="700">N pós-DR protegido</text>}
        {spec.bep && <CalloutBadge x={90} y={470} text="Barramento BEP" targetX={593} targetY={205} />}

        {Array.from({length:spec.phases}).map((_,i)=>{
          const colors=["#dc2626","#78350f","#475569"];
          return <WirePath key={i} d={`M ${75+i*18} 65 C ${75+i*18} 95, ${generalX+9+i*18} 95, ${generalX+9+i*18} 108`} color={colors[i]} />;
        })}
        <WirePath d="M 585 500 C 585 470, 585 430, 585 205" color="#16a34a" dashed />
        <WirePath d="M 650 500 C 650 470, 650 430, 650 205" color="#0ea5e9" />
        {spec.dps !== "none" && <WirePath d={`M ${dpsX+dpsPoles*9} 194 C ${dpsX+dpsPoles*9} 225, 585 220, 585 205`} color="#16a34a" dashed />}
      </QdcChassis>

      <rect x="30" y="560" width="700" height="42" rx="5" fill="#172554" />
      <text x="48" y="578" fontSize="11" fontWeight="700" fill="#fff">Quadro de Distribuição — {title}</text>
      <g transform="translate(48 590)">
        <circle cx="0" cy="0" r="4" fill="#dc2626" /><text x="7" y="3" fontSize="8" fill="#fff">Fase (L)</text>
        <circle cx="82" cy="0" r="4" fill="#0ea5e9" /><text x="89" y="3" fontSize="8" fill="#fff">Neutro (N)</text>
        <circle cx="174" cy="0" r="4" fill="#16a34a" /><text x="181" y="3" fontSize="8" fill="#fff">Terra (PE)</text>
      </g>
    </svg>
  );
}
