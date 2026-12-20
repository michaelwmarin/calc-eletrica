import type { ReactNode } from "react";

export function DinBreaker({ x, y, poles = 1, label }: { x:number; y:number; poles?:number; label:string }) {
  const w = poles * 18;
  return (
    <g>
      <rect x={x} y={y} width={w} height="86" rx="3" fill="#e2e8f0" stroke="#94a3b8" />
      {[0,1].map((row) => (
        <g key={row}>
          {Array.from({length:poles}).map((_,i) => (
            <g key={i}>
              <rect x={x+5+i*18} y={row ? y+78 : y-5} width="8" height="9" rx="2" fill="#64748b" />
              <circle cx={x+9+i*18} cy={row ? y+82 : y-1} r="2" fill="#cbd5e1" />
            </g>
          ))}
        </g>
      ))}
      <rect x={x+3} y={y+18} width={w-6} height="34" rx="2" fill="#f8fafc" />
      <rect x={x+w/2-5} y={y+24} width="10" height="22" rx="2" fill="#1e293b" />
      <path d={`M ${x+w/2} ${y+26} l 3 -8`} stroke="#475569" strokeWidth="2" />
      <text x={x+w/2} y={y+68} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">{label}</text>
    </g>
  );
}

export function DinDps({ x, y, poles }: { x:number; y:number; poles:number }) {
  const w = poles * 18;
  return (
    <g>
      <rect x={x} y={y} width={w} height="86" rx="3" fill="#dc2626" stroke="#991b1b" />
      <rect x={x+4} y={y+8} width={w-8} height="18" rx="2" fill="#fecaca" />
      <circle cx={x+w/2} cy={y+17} r="5" fill="#22c55e" stroke="#166534" />
      <text x={x+w/2} y={y+48} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">DPS</text>
      <text x={x+w/2} y={y+60} textAnchor="middle" fontSize="7" fill="#fff">275V II</text>
    </g>
  );
}

export function DinDr({ x, y, poles }: { x:number; y:number; poles:number }) {
  const w = poles * 18;
  return (
    <g>
      <rect x={x} y={y} width={w} height="86" rx="3" fill="#f8fafc" stroke="#64748b" />
      <circle cx={x+w-10} cy={y+18} r="6" fill="#0ea5e9" stroke="#0369a1" />
      <text x={x+w-10} y={y+21} textAnchor="middle" fontSize="7" fill="#fff" fontWeight="700">T</text>
      <path d={`M ${x+7} ${y+45} Q ${x+13} ${y+35} ${x+19} ${y+45} T ${x+31} ${y+45}`} fill="none" stroke="#475569" strokeWidth="1.5" />
      <rect x={x+4} y={y+24} width="10" height="26" rx="2" fill="#1e293b" />
      <text x={x+w/2} y={y+68} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#334155">{poles===4?"63A 30mA":"40A 30mA"}</text>
    </g>
  );
}

export function BrassBusbar({ x, y, height, side, postDr=false }: { x:number;y:number;height:number;side:"PE"|"N";postDr?:boolean }) {
  const color = side==="PE" ? "#16a34a" : postDr ? "#38bdf8" : "#0ea5e9";
  const label = side==="PE" ? "PE" : postDr ? "N Pós-DR" : "N Pré-DR";
  return (
    <g>
      <rect x={x} y={y} width="16" height={height} rx="3" fill="#ca8a04" stroke="#a16207" />
      {Array.from({length:Math.floor(height/26)}).map((_,i)=>(
        <circle key={i} cx={x+8} cy={y+13+i*26} r="4" fill="#facc15" stroke="#713f12" />
      ))}
      <text x={x+(side==="PE"?-8:24)} y={y-8} textAnchor={side==="PE"?"end":"start"} fontSize="9" fontWeight="700" fill={color}>{label}</text>
    </g>
  );
}

export function CombBusbar({ x, y, phases }: { x:number;y:number;phases:number }) {
  const colors=["#dc2626","#78350f","#475569"];
  return (
    <g>
      {Array.from({length:phases}).map((_,i)=>(
        <path key={i} d={`M ${x+i*18} ${y} v 22`} stroke={colors[i]} strokeWidth="7" />
      ))}
      <rect x={x-4} y={y-6} width={Math.max(18,phases*18)} height="7" rx="2" fill="#64748b" />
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
  const w=Math.max(82,text.length*6.2);
  return (
    <g>
      <path d={`M ${x+w/2} ${y+18} L ${targetX} ${targetY}`} stroke="#64748b" strokeWidth="1" />
      <circle cx={targetX} cy={targetY} r="3" fill="#64748b" />
      <rect x={x} y={y} width={w} height="18" rx="9" fill="#fff" stroke="#94a3b8" />
      <text x={x+w/2} y={y+12} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">{text}</text>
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
      <rect x="30" y="20" width="700" height="540" rx="14" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="4" />
      <rect x="48" y="38" width="664" height="500" rx="8" fill="url(#qdcInside)" stroke="#94a3b8" />
      {[70,690].map((x)=><g key={x}>{[65,510].map(y=><circle key={y} cx={x} cy={y} r="7" fill="#94a3b8" stroke="#64748b" />)}</g>)}
      <rect x="55" y="164" width="650" height="12" rx="3" fill="#64748b" />
      <rect x="55" y="354" width="650" height="12" rx="3" fill="#64748b" />
      {children}
    </g>
  );
}
