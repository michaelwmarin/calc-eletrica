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
  const terminalCount = spec.circuits.length + (spec.subquadro || spec.tue ? 1 : 0);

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

        {/* Entradas superiores ortogonais */}
        {Array.from({length:spec.phases}).map((_,i)=>(
          <WirePath key={`entrada-fase-${i}`} d={`M ${generalX+24+i*14} 38 V ${upperY}`} color={phaseColors[i]} />
        ))}
        <WirePath d="M 696 38 V 190" color="#0ea5e9" />
        <WirePath d="M 38 38 V 190" color="#16a34a" dashed />

        {/* Saída fase do geral: descida organizada e alimentação horizontal no trilho inferior */}
        {Array.from({length:spec.phases}).map((_,i)=>{
          const generalBottom = generalX + 24 + i * 14;
          const terminalTop = circuitStart + 24 + i * circuitGap;
          return (
            <WirePath
              key={`geral-saida-${i}`}
              d={`M ${generalBottom} ${upperY+120} V 262 H ${terminalTop} Q ${terminalTop} 270 ${terminalTop} 278 V ${lowerY}`}
              color={phaseColors[i]}
            />
          );
        })}

        {/* Jumpers horizontais nítidos entre os bornes superiores dos terminais */}
        {Array.from({length:spec.phases}).map((_,i)=>{
          const firstX=circuitStart+24;
          const lastX=circuitStart+24+(terminalCount-1)*circuitGap;
          return (
            <WirePath
              key={`pente-${i}`}
              d={`M ${firstX+i*2} ${278+i*4} H ${lastX+i*2}`}
              color={phaseColors[i]}
            />
          );
        })}

        {spec.dps !== "none" && (
          <WirePath d={`M ${dpsX+dpsPoles*24} ${upperY+120} V 206 H 38 V 190`} color="#16a34a" dashed />
        )}
        {spec.dr !== "none" && (
          <WirePath d={`M ${drX+drPoles*24} ${upperY+120} V 206 H 696 V 190`} color="#0ea5e9" />
        )}

        {/* Saída de fase dos circuitos: apenas vertical até os eletrodutos inferiores */}
        {spec.circuits.map((c,index)=>{
          const terminalX=circuitStart+24+index*circuitGap;
          const outletX=circuitStart+24+index*circuitGap;
          return (
            <WirePath
              key={`saida-fase-${c.label}`}
              d={`M ${terminalX} ${lowerY+120} V 538 H ${outletX} V 556`}
              color={phaseColors[index%spec.phases]}
            />
          );
        })}

        {/* PE direto dos parafusos da régua esquerda: canaleta esquerda + curva + canaleta inferior */}
        {spec.circuits.map((c,index)=>{
          const outletX=circuitStart+24+index*circuitGap;
          return (
            <WirePath
              key={`saida-pe-${c.label}`}
              d={`M 38 ${208+index*42} V 512 Q 38 526 52 526 H ${outletX-8} Q ${outletX+4} 526 ${outletX+4} 538 V 556`}
              color="#16a34a"
              dashed
            />
          );
        })}

        {/* N direto dos parafusos da régua direita: canaleta direita + curva + canaleta inferior */}
        {spec.circuits.map((c,index)=>{
          const outletX=circuitStart+24+index*circuitGap;
          return (
            <WirePath
              key={`saida-n-${c.label}`}
              d={`M 696 ${208+index*42} V 512 Q 696 526 682 526 H ${outletX+12} Q ${outletX} 526 ${outletX} 538 V 556`}
              color="#0ea5e9"
            />
          );
        })}

        {spec.circuits.map((c,index)=>(
          <g key={`eletroduto-${c.label}`}>
            <rect x={circuitStart+index*circuitGap+8} y="538" width="32" height="18" rx="5" fill="#94a3b8" stroke="#475569" />
            <text x={circuitStart+index*circuitGap+24} y="550" textAnchor="middle" fontSize="7" fill="#334155">SAÍDA</text>
          </g>
        ))}
      </QdcChassis>

      <rect x="30" y="560" width="700" height="32" rx="5" fill="#172554" />
      <text x="48" y="580" fontSize="10" fontWeight="700" fill="#fff">Quadro de Distribuição — {title}</text>

      {/* Callouts em margens livres */}
      <CalloutBadge x={88} y={43} text="Disjuntor Geral" targetX={generalX+24} targetY={upperY+12} />
      {spec.dps !== "none" && <CalloutBadge x={88} y={218} text="DPS" targetX={dpsX+dpsPoles*24} targetY={upperY+50} />}
      {spec.dr !== "none" && <CalloutBadge x={88} y={244} text="DR 30mA" targetX={drX+drPoles*24} targetY={upperY+50} />}
      <CalloutBadge x={48} y={274} text="Barramento PE" targetX={38} targetY={325} />
      <CalloutBadge x={598} y={274} text="Barramento N" targetX={696} targetY={325} />
      <CalloutBadge x={280} y={466} text="Disjuntores Circuitos" targetX={circuitStart+24} targetY={lowerY+60} />
    </svg>
  );
}
