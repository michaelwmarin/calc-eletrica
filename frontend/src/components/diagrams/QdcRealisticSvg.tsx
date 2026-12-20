"use client";

import type { WiringDiagram } from "@/data/diagrams";
import { QDC_SPECS } from "./qdcSpecs";
import { BrassBusbar, CalloutBadge, CombBusbar, DinBreaker, DinDps, DinDr, QdcChassis, WirePath } from "./qdcPrimitives";

const phaseColors = ["#dc2626", "#78350f", "#475569"];

export function QdcRealisticSvg({ variant, title, className="" }: { variant: WiringDiagram["svgVariant"]; title:string; className?:string }) {
  const spec = QDC_SPECS[variant];
  const dpsPoles = spec.dps==="none" ? 0 : spec.dps==="1P" ? 1 : spec.dps==="2P" ? 2 : spec.dps==="3P" ? 3 : 4;
  const drPoles = spec.dr==="4P" ? 4 : spec.dr==="none" ? 0 : 2;
  let cursor = 150;
  const dpsX = spec.dps==="none" ? 0 : cursor;
  if (spec.dps !== "none") cursor += dpsPoles * 48 + 3;
  const drX = spec.dr==="none" ? 0 : cursor;
  if (spec.dr !== "none") cursor += drPoles * 48 + 3;
  const generalX = cursor;
  const upperY = 72;

  const circuitStart = 110;
  const circuitGap = 52;
  const lowerY = 302;
  const lowerRailY = 345;

  return (
    <svg viewBox="0 0 760 600" role="img" aria-label={`Montagem realista do quadro ${title}`} className={`w-full h-auto rounded-lg ${className}`}>
      <QdcChassis>
        {spec.dps !== "none" && <DinDps x={dpsX} y={upperY} poles={dpsPoles} />}
        {spec.dr !== "none" && <DinDr x={drX} y={upperY} poles={drPoles} />}
        <DinBreaker x={generalX} y={upperY} poles={spec.generalPoles} label={`${spec.generalRating} Curva C`} />

        {spec.comb !== "none" && <CombBusbar x={circuitStart + 24} y={lowerRailY - 24} phases={spec.comb==="mono"?1:spec.comb==="bi"?2:3} />}
        {spec.circuits.map((c,index)=>{
          const x=circuitStart+index*circuitGap;
          return <DinBreaker key={c.label} x={x} y={lowerY} poles={1} label={c.label} />;
        })}
        {spec.subquadro && (
          <DinBreaker x={circuitStart+spec.circuits.length*circuitGap} y={lowerY} poles={spec.phases} label="C32 ALIMENTADOR" />
        )}
        {spec.tue && (
          <DinBreaker x={circuitStart+spec.circuits.length*circuitGap} y={lowerY} poles={1} label="C32 TUE" />
        )}

        <BrassBusbar x={38} y={190} height={270} side="PE" />
        <BrassBusbar x={696} y={190} height={270} side="N" postDr={spec.dr !== "none"} />

        {/* Entrada superior: fases, neutro e PE */}
        {Array.from({length:spec.phases}).map((_,i)=>(
          <WirePath key={`entrada-fase-${i}`} d={`M ${generalX+24+i*14} 38 C ${generalX+24+i*14} 54, ${generalX+24+i*14} 58, ${generalX+24+i*14} ${upperY}`} color={phaseColors[i]} />
        ))}
        <WirePath d="M 696 38 C 696 62, 696 110, 696 190" color="#0ea5e9" />
        <WirePath d="M 38 38 C 38 62, 38 110, 38 190" color="#16a34a" dashed />

        {/* Saída inferior do geral, DPS/DR e alimentação dos circuitos */}
        {Array.from({length:spec.phases}).map((_,i)=>(
          <WirePath key={`geral-saida-${i}`} d={`M ${generalX+24+i*14} ${upperY+120} C ${generalX+24+i*14} 235, ${circuitStart+24+i*14} 248, ${circuitStart+24+i*14} ${lowerY}`} color={phaseColors[i]} />
        ))}
        {spec.dps !== "none" && (
          <WirePath d={`M ${dpsX+dpsPoles*24} ${upperY+120} C ${dpsX+dpsPoles*24} 218, 38 205, 38 190`} color="#16a34a" dashed />
        )}
        {spec.dr !== "none" && (
          <WirePath d={`M ${drX+drPoles*24} ${upperY+120} C ${drX+drPoles*24} 230, 696 220, 696 190`} color="#0ea5e9" />
        )}

        {/* Neutro e PE dos circuitos descendem pelas canaletas laterais */}
        {spec.circuits.map((c,index)=>{
          const x=circuitStart+index*circuitGap+24;
          return (
            <g key={`saida-${c.label}`}>
              <WirePath d={`M ${x} ${lowerY+120} C ${x} 470, ${x} 500, ${x} 542`} color={phaseColors[index%spec.phases]} />
              <WirePath d={`M ${x+8} ${lowerY+120} C 610 478, 696 500, 696 542`} color="#0ea5e9" />
              <WirePath d={`M ${x+16} ${lowerY+120} C 88 478, 38 500, 38 542`} color="#16a34a" dashed />
            </g>
          );
        })}

        {/* saída inferior para eletrodutos da base */}
        {spec.circuits.map((c,index)=>(
          <g key={`eletroduto-${c.label}`}>
            <rect x={circuitStart+index*circuitGap+8} y="538" width="32" height="18" rx="5" fill="#94a3b8" stroke="#475569" />
            <text x={circuitStart+index*circuitGap+24} y="550" textAnchor="middle" fontSize="7" fill="#334155">SAÍDA</text>
          </g>
        ))}
      </QdcChassis>

      <rect x="30" y="560" width="700" height="32" rx="5" fill="#172554" />
      <text x="48" y="580" fontSize="10" fontWeight="700" fill="#fff">Quadro de Distribuição — {title}</text>
      <g transform="translate(48 595)">
        <circle cx="0" cy="0" r="4" fill="#dc2626" /><text x="7" y="3" fontSize="8" fill="#334155">Fase (L)</text>
        <circle cx="82" cy="0" r="4" fill="#0ea5e9" /><text x="89" y="3" fontSize="8" fill="#334155">Neutro (N)</text>
        <circle cx="174" cy="0" r="4" fill="#16a34a" /><text x="181" y="3" fontSize="8" fill="#334155">Terra (PE)</text>
      </g>

      {/* Callouts em área livre, na camada superior */}
      <CalloutBadge x={88} y={43} text="Disjuntor Geral" targetX={generalX+24} targetY={upperY+12} />
      {spec.dps !== "none" && <CalloutBadge x={88} y={218} text="DPS" targetX={dpsX+dpsPoles*24} targetY={upperY+50} />}
      {spec.dr !== "none" && <CalloutBadge x={88} y={244} text="DR 30mA" targetX={drX+drPoles*24} targetY={upperY+50} />}
      <CalloutBadge x={48} y={500} text="Barramento PE" targetX={38} targetY={300} />
      <CalloutBadge x={598} y={500} text="Barramento N" targetX={696} targetY={300} />
      <CalloutBadge x={280} y={485} text="Disjuntores Circuitos" targetX={circuitStart+24} targetY={lowerY+60} />
    </svg>
  );
}
