import type { ReactNode } from "react";

const POLE_WIDTH = 48;
const MODULE_HEIGHT = 120;

export const DIN_POLE_WIDTH = POLE_WIDTH;
export const dinPoleX = (x: number, index: number) => x + index * POLE_WIDTH + POLE_WIDTH / 2;

export function DinBreaker({ x, y, poles = 1, label }: { x:number; y:number; poles?:number; label:string }) {
  const w = poles * POLE_WIDTH;
  const parts = label.split(" ");
  const isRatingLabel = /^\d+A$/.test(parts[0]);
  const firstLine = isRatingLabel ? parts[0] : parts.slice(0,1).join(" ");
  const secondLine = isRatingLabel ? parts.slice(1).join(" ") : parts.slice(1).join(" ");
  return (
    <g>
      <rect x={x} y={y} width={w} height={MODULE_HEIGHT} rx="4" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
      {Array.from({ length: poles }).map((_, i) => (
        <g key={i}>
          <rect x={x + i * POLE_WIDTH + 15} y={y - 7} width="18" height="10" rx="3" fill="#64748b" />
          <circle cx={x + i * POLE_WIDTH + 24} cy={y - 2} r="3" fill="#cbd5e1" />
          <rect x={x + i * POLE_WIDTH + 15} y={y + MODULE_HEIGHT - 3} width="18" height="10" rx="3" fill="#64748b" />
          <circle cx={x + i * POLE_WIDTH + 24} cy={y + MODULE_HEIGHT + 2} r="3" fill="#cbd5e1" />
        </g>
      ))}
      <rect x={x + 5} y={y + 19} width={w - 10} height="38" rx="3" fill="#f8fafc" />
      <rect x={x + w / 2 - 7} y={y + 27} width="14" height="31" rx="3" fill="#1e293b" />
      <path d={`M ${x + w / 2} ${y + 31} l 4 -10`} stroke="#475569" strokeWidth="2.5" />
      <text x={x + w / 2} y={y + 78} textAnchor="middle" fontSize={poles === 1 ? "11" : "10"} fontWeight="700" fill="#334155">
        {firstLine}
      </text>
      {secondLine && (
        <text x={x + w / 2} y={y + 94} textAnchor="middle" fontSize="9" fontWeight="700" fill="#334155">
          {secondLine}
        </text>
      )}
    </g>
  );
}

export function DinDps({ x, y, poles }: { x:number; y:number; poles:number }) {
  const w = poles * POLE_WIDTH;
  return (
    <g>
      <rect x={x} y={y} width={w} height={MODULE_HEIGHT} rx="4" fill="#dc2626" stroke="#991b1b" strokeWidth="2" />
      {Array.from({ length: poles }).map((_, i) => (
        <g key={i}>
          {i > 0 && <line x1={x + i * POLE_WIDTH} y1={y + 4} x2={x + i * POLE_WIDTH} y2={y + MODULE_HEIGHT - 4} stroke="#991b1b" strokeWidth="2" />}
          <rect x={x + i * POLE_WIDTH + 15} y={y - 7} width="18" height="10" rx="3" fill="#64748b" />
          <circle cx={x + i * POLE_WIDTH + 24} cy={y - 2} r="3" fill="#cbd5e1" />
          <rect x={x + i * POLE_WIDTH + 15} y={y + MODULE_HEIGHT - 3} width="18" height="10" rx="3" fill="#64748b" />
          <circle cx={x + i * POLE_WIDTH + 24} cy={y + MODULE_HEIGHT + 2} r="3" fill="#cbd5e1" />
          <circle cx={x + i * POLE_WIDTH + 24} cy={y + 21} r="7" fill="#22c55e" stroke="#166534" strokeWidth="2" />
        </g>
      ))}
      <text x={x + w / 2} y={y + 67} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">DPS</text>
      <text x={x + w / 2} y={y + 86} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">275V</text>
      <text x={x + w / 2} y={y + 102} textAnchor="middle" fontSize="8" fill="#fff">Classe II</text>
    </g>
  );
}

export function DinDr({ x, y, poles }: { x:number; y:number; poles:number }) {
  const w = poles * POLE_WIDTH;
  return (
    <g>
      <rect x={x} y={y} width={w} height={MODULE_HEIGHT} rx="4" fill="#f8fafc" stroke="#64748b" strokeWidth="2" />
      <circle cx={x + w - 20} cy={y + 18} r="9" fill="#0ea5e9" stroke="#0369a1" />
      <text x={x + w - 20} y={y + 22} textAnchor="middle" fontSize="9" fill="#fff" fontWeight="700">T</text>
      <rect x={x + 8} y={y + 32} width="18" height="34" rx="3" fill="#1e293b" />
      <path d={`M ${x + w / 2 - 8} ${y + 50} q 8 -16 16 0 t 16 0`} fill="none" stroke="#475569" strokeWidth="2" />
      <text x={x + w / 2} y={y + 88} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">{poles === 4 ? "63A 30mA" : "40A 30mA"}</text>
    </g>
  );
}

export function BrassBusbar({ x, y, height, side, postDr=false, labelOverride }: { x:number;y:number;height:number;side:"PE"|"N";postDr?:boolean;labelOverride?:string }) {
  const label = labelOverride ?? (side==="PE" ? "BARRAMENTO PE" : postDr ? "N PRÉ-DR" : "BARRAMENTO N");
  return (
    <g>
      <rect x={x - 8} y={y} width="16" height={height} rx="3" fill="#ca8a04" stroke="#713f12" strokeWidth="2" />
      {Array.from({length:Math.max(3,Math.floor(height/32))}).map((_,i)=>(
        <g key={i}>
          <circle cx={x} cy={y+18+i*32} r="5" fill="#facc15" stroke="#713f12" />
          <circle cx={x} cy={y+18+i*32} r="1.5" fill="#713f12" />
        </g>
      ))}
      <text x={side==="PE"?x+18:x-18} y={y-10} textAnchor={side==="PE"?"start":"end"} fontSize="8" fontWeight="700" fill={side==="PE"?"#166534":"#0369a1"}>{label}</text>
    </g>
  );
}

export function CombBusbar({ x, y, phases }: { x:number;y:number;phases:number }) {
  const colors=["#dc2626","#78350f","#475569"];
  return (
    <g>
      {Array.from({length:phases}).map((_,i)=><path key={i} d={`M ${x+i*48} ${y} v 28`} stroke={colors[i]} strokeWidth="8" />)}
      <rect x={x-5} y={y-7} width={Math.max(48,phases*48)} height="8" rx="2" fill="#64748b" />
    </g>
  );
}

export function WirePath({ d, color, dashed=false }: { d:string;color:string;dashed?:boolean }) {
  return (
    <g fill="none">
      <path d={d} stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed?"8 5":undefined} />
      <path d={d} stroke="#fff" strokeOpacity=".22" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function CalloutBadge({ x, y, text, targetX, targetY }: { x:number;y:number;text:string;targetX:number;targetY:number }) {
  const w=Math.max(92,text.length*6.5);
  return (
    <g>
      <path d={`M ${x+w/2} ${y+20} L ${targetX} ${targetY}`} stroke="#64748b" strokeWidth="1" />
      <circle cx={targetX} cy={targetY} r="3" fill="#64748b" />
      <rect x={x} y={y} width={w} height="20" rx="10" fill="#fff" stroke="#94a3b8" />
      <text x={x+w/2} y={y+13} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">{text}</text>
    </g>
  );
}

export function QdcChassis({ children }: { children: ReactNode }) {
  return (
    <g>
      <defs>
        <linearGradient id="qdcInside" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e2e8f0" />
          <stop offset="1" stopColor="#cbd5e1" />
        </linearGradient>
      </defs>
      <rect x="22" y="18" width="716" height="544" rx="14" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="4" />
      <rect x="48" y="38" width="664" height="504" rx="8" fill="url(#qdcInside)" stroke="#94a3b8" />
      {[70,690].map((x)=><g key={x}>{[65,515].map(y=><circle key={y} cx={x} cy={y} r="7" fill="#94a3b8" stroke="#64748b" />)}</g>)}
      <rect x="82" y="155" width="596" height="14" rx="3" fill="#64748b" />
      <rect x="82" y="345" width="596" height="14" rx="3" fill="#64748b" />
      {children}
    </g>
  );
}
