"use client";

import type { WiringDiagram } from "@/data/diagrams";
import { QDC_SPECS } from "./qdcSpecs";
import { BrassBusbar, CalloutBadge, CombBusbar, DinBreaker, DinDps, DinDr, QdcChassis, WirePath, dinPoleX } from "./qdcPrimitives";

const phaseColors = ["#dc2626", "#78350f", "#475569"];

export function QdcRealisticSvg({ variant, title, className="" }: { variant: WiringDiagram["svgVariant"]; title:string; className?:string }) {
  const spec = QDC_SPECS[variant];
  const dpsPoles = spec.dps==="none" ? 0 : spec.dps==="1P" ? 1 : spec.dps==="2P" ? 2 : spec.dps==="3P" ? 3 : 4;
  const drPoles = spec.dr==="4P" ? 4 : spec.dr==="none" ? 0 : 2;
  const generalX = 150;
  const generalW = spec.generalPoles * 48;
  const dpsX = spec.dps==="none" ? 0 : generalX + generalW + 8;
  const dpsW = dpsPoles * 48;
  const drX = spec.dr==="none" ? 0 : (spec.dps==="none" ? generalX + generalW + 8 : dpsX + dpsW + 8);
  const upperY = 72;
  const circuitStart = 110;
  const circuitGap = 52;
  const lowerY = 302;
  const lowerRailY = 345;
  const terminalCount = spec.circuits.length + (spec.subquadro || spec.tue ? 1 : 0);

  return (
    <svg viewBox="0 0 760 624" role="img" aria-label={`Montagem realista do quadro ${title}`} className={`w-full h-auto rounded-lg ${className}`}>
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
        {spec.dr==="none" ? (
          <BrassBusbar x={696} y={190} height={270} side="N" />
        ) : (
          <>
            <BrassBusbar x={696} y={190} height={124} side="N" postDr labelOverride="N PRÉ-DR" />
            <BrassBusbar x={696} y={346} height={114} side="N" postDr labelOverride="N PÓS-DR" />
          </>
        )}

        {/* Entradas superiores ortogonais */}
        {Array.from({length:spec.phases}).map((_,i)=>(
          <WirePath key={`entrada-fase-${i}`} d={`M ${dinPoleX(generalX,i)} 38 V ${upperY-7}`} color={phaseColors[i]} />
        ))}
        <WirePath d="M 696 38 V 190" color="#0ea5e9" />
        <WirePath d="M 38 38 V 190" color="#16a34a" dashed />

        {/* Geral → DPS → DR: cada fase ocupa seu próprio polo */}
        {Array.from({length:spec.phases}).map((_,i)=>{
          const generalPole=dinPoleX(generalX,i);
          if (spec.dps !== "none") {
            const dpsPole=dinPoleX(dpsX,i);
            return (
              <g key={`geral-dps-${i}`}>
                <WirePath d={`M ${generalPole} ${upperY+120} V 232 H ${dpsPole} V ${upperY}`} color={phaseColors[i]} />
                {spec.dr !== "none" && <WirePath d={`M ${dpsPole} ${upperY+120} V 248 H ${dinPoleX(drX,i)} V ${upperY}`} color={phaseColors[i]} />}
              </g>
            );
          }
          if (spec.dr !== "none") {
            return <WirePath key={`geral-dr-${i}`} d={`M ${generalPole} ${upperY+120} V 248 H ${dinPoleX(drX,i)} V ${upperY}`} color={phaseColors[i]} />;
          }
          return null;
        })}

        {/* Saídas DPS para PE e, quando não houver DR, para os circuitos */}
        {spec.dps !== "none" && Array.from({length:spec.dps==="3P+N"?3:dpsPoles}).map((_,i)=>(
          <g key={`dps-pe-${i}`}>
            <WirePath d={`M ${dinPoleX(dpsX,i)} ${upperY+120} V 206 H 38 V 190`} color="#16a34a" dashed />
            {spec.dr==="none" && Array.from({length:terminalCount}).map((__,j)=>{
              if (j % spec.phases !== i) return null;
              const terminalX=circuitStart+24+j*circuitGap;
              return <WirePath key={`dps-circuit-${i}-${j}`} d={`M ${dinPoleX(dpsX,i)} ${upperY+120} V 262 H ${terminalX} V ${lowerY}`} color={phaseColors[i]} />;
            })}
          </g>
        ))}

        {/* Saídas inferiores do DR para circuitos, uma fase por borne */}
        {spec.dr !== "none" && Array.from({length:terminalCount}).map((__,j)=>{
          const phase=j % spec.phases;
          const terminalX=circuitStart+24+j*circuitGap;
          return <WirePath key={`dr-circuit-${j}`} d={`M ${dinPoleX(drX,phase)} ${upperY+120} V 262 H ${terminalX} V ${lowerY}`} color={phaseColors[phase]} />;
        })}

        {spec.dr==="none" && spec.dps==="none" && Array.from({length:terminalCount}).map((__,j)=>{
          const phase=j % spec.phases;
          const terminalX=circuitStart+24+j*circuitGap;
          return <WirePath key={`general-circuit-${j}`} d={`M ${dinPoleX(generalX,phase)} ${upperY+120} V 262 H ${terminalX} V ${lowerY}`} color={phaseColors[phase]} />;
        })}

        {spec.dr !== "none" && (
          <>
            <WirePath d={`M 696 190 V 38 H ${dinPoleX(drX,drPoles-1)} V ${upperY}`} color="#0ea5e9" />
            <WirePath d={`M ${dinPoleX(drX,drPoles-1)} ${upperY+120} V 270 H 696 V 346`} color="#0ea5e9" />
          </>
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
              d={`M 38 ${208+index*42} V 516 Q 38 526 48 526 H ${outletX-8} Q ${outletX-8} 526 ${outletX-8} 538 V 556`}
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
              d={`M 696 ${208+index*42} V 526 Q 696 536 686 536 H ${outletX+12} Q ${outletX+12} 536 ${outletX+12} 538 V 556`}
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

      <rect x="30" y="560" width="700" height="46" rx="5" fill="#172554" />
      <text x="48" y="580" fontSize="10" fontWeight="700" fill="#fff">Quadro de Distribuição — {title}</text>
      <g transform="translate(48 600)">
        <circle cx="0" cy="0" r="4" fill="#dc2626" /><text x="7" y="3" fontSize="8" fill="#fff">Fase (L)</text>
        <circle cx="82" cy="0" r="4" fill="#0ea5e9" /><text x="89" y="3" fontSize="8" fill="#fff">Neutro (N)</text>
        <circle cx="174" cy="0" r="4" fill="#16a34a" /><text x="181" y="3" fontSize="8" fill="#fff">Terra (PE)</text>
      </g>

      {/* Callouts em margens livres */}
      <CalloutBadge x={88} y={43} text="Disjuntor Geral" targetX={dinPoleX(generalX,0)} targetY={upperY+12} />
      {spec.dps !== "none" && <CalloutBadge x={88} y={218} text="DPS" targetX={dpsX+dpsPoles*24} targetY={upperY+50} />}
      {spec.dr !== "none" && <CalloutBadge x={520} y={18} text="DR 30mA" targetX={drX+drPoles*24} targetY={upperY+50} />}
      <CalloutBadge x={48} y={274} text="Barramento PE" targetX={38} targetY={325} />
      <CalloutBadge x={598} y={274} text="Barramento N" targetX={696} targetY={325} />
      <CalloutBadge x={280} y={466} text="Disjuntores Circuitos" targetX={circuitStart+24} targetY={lowerY+60} />
    </svg>
  );
}
