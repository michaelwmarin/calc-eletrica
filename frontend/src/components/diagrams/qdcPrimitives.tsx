import type { ReactNode } from "react";

const POLE_WIDTH = 48;
const MODULE_HEIGHT = 120;

export const DIN_POLE_WIDTH = POLE_WIDTH;
export const dinPoleX = (x: number, index: number) => x + index * POLE_WIDTH + POLE_WIDTH / 2;

function Terminals({ x, y, poles }: { x: number; y: number; poles: number }) {
  return (
    <>
      {Array.from({ length: poles }).map((_, i) => (
        <g key={i}>
          {[y - 7, y + MODULE_HEIGHT - 3].map((ty) => (
            <g key={ty}>
              <rect x={x + i * POLE_WIDTH + 15} y={ty} width="18" height="10" rx="2" fill="#64748b" />
              <circle cx={x + i * POLE_WIDTH + 24} cy={ty + 5} r="3" fill="#cbd5e1" />
            </g>
          ))}
        </g>
      ))}
    </>
  );
}

export function DinBreaker({ x, y, poles = 1, label }: { x: number; y: number; poles?: number; label: string }) {
  const w = poles * POLE_WIDTH;
  const amps = /^(\d+ A|\S+)\s*(.*)$/.exec(label);
  const firstLine = amps?.[1] ?? label;
  const secondLine = amps?.[2] ?? "";
  return (
    <g>
      <Terminals x={x} y={y} poles={poles} />
      <rect x={x} y={y} width={w} height={MODULE_HEIGHT} rx="4" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.5" />
      <rect x={x + 5} y={y + 19} width={w - 10} height="38" rx="3" fill="#ffffff" stroke="#e2e8f0" />
      <rect x={x + w / 2 - 7} y={y + 23} width="14" height="30" rx="2" fill="#334155" />
      <text x={x + w / 2} y={y + 78} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">
        {firstLine}
      </text>
      {secondLine && (
        <text x={x + w / 2} y={y + 94} textAnchor="middle" fontSize={Math.min(9, (w * 1.35) / secondLine.length)} fontWeight="600" fill="#475569">
          {secondLine}
        </text>
      )}
    </g>
  );
}

export function DinDps({ x, y, poles }: { x: number; y: number; poles: string[] }) {
  return (
    <g>
      <Terminals x={x} y={y} poles={poles.length} />
      {poles.map((polo, i) => {
        const cx = x + i * POLE_WIDTH + POLE_WIDTH / 2;
        return (
          <g key={polo}>
            <rect x={x + i * POLE_WIDTH} y={y} width={POLE_WIDTH} height={MODULE_HEIGHT} rx="4" fill="#64748b" stroke="#475569" strokeWidth="1.5" />
            <text x={cx} y={y + 17} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">{polo}</text>
            <rect x={cx - 9} y={y + 27} width="18" height="11" rx="2" fill="#4ade80" stroke="#334155" />
            <text x={cx} y={y + 60} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">DPS</text>
            <text x={cx} y={y + 78} textAnchor="middle" fontSize="9" fontWeight="600" fill="#fff">275 V</text>
            <text x={cx} y={y + 91} textAnchor="middle" fontSize="8" fill="#fff">classe II</text>
            <text x={cx} y={y + 111} textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">PE</text>
          </g>
        );
      })}
    </g>
  );
}

/** Um rótulo por polo. Polo sem ligação recebe "-". */
export function DinDr({ x, y, poles }: { x: number; y: number; poles: string[] }) {
  const w = poles.length * POLE_WIDTH;
  return (
    <g>
      <Terminals x={x} y={y} poles={poles.length} />
      <rect x={x} y={y} width={w} height={MODULE_HEIGHT} rx="4" fill="#ffffff" stroke="#64748b" strokeWidth="1.5" />
      {poles.map((polo, i) => {
        const cx = x + i * POLE_WIDTH + POLE_WIDTH / 2;
        const cor = polo === "N" ? "#0369a1" : polo === "-" ? "#94a3b8" : "#0f172a";
        return (
          <g key={i} fontSize="10" fontWeight="700" fill={cor} textAnchor="middle">
            <text x={cx} y={y + 16}>{polo}</text>
            <text x={cx} y={y + 112}>{polo}</text>
          </g>
        );
      })}
      <rect x={x + 15} y={y + 28} width="18" height="32" rx="2" fill="#334155" />
      <rect x={x + w - 34} y={y + 34} width="20" height="20" rx="3" fill="#2563eb" />
      <text x={x + w - 24} y={y + 48} textAnchor="middle" fontSize="11" fill="#fff" fontWeight="700">T</text>
      <text x={x + w / 2} y={y + 78} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">{`DR ${poles.length}P`}</text>
      <text x={x + w / 2} y={y + 92} textAnchor="middle" fontSize="9" fontWeight="600" fill="#475569">{poles.length === 4 ? "63 A / 30 mA" : "40 A / 30 mA"}</text>
    </g>
  );
}

export function BrassBusbar({ x, y, height, side, label }: { x: number; y: number; height: number; side: "PE" | "N"; label: string }) {
  const cor = side === "PE" ? "#166534" : "#0369a1";
  return (
    <g>
      <rect x={x - 8} y={y} width="16" height={height} rx="2" fill="#d4a72c" stroke="#854d0e" strokeWidth="1.5" />
      {Array.from({ length: Math.max(2, Math.floor((height - 8) / 26)) }).map((_, i) => (
        <circle key={i} cx={x} cy={y + 14 + i * 26} r="4.5" fill="#fde68a" stroke="#854d0e" />
      ))}
      <text
        transform={`translate(${side === "PE" ? x - 13 : x + 20} ${y + height / 2}) rotate(-90)`}
        textAnchor="middle"
        fontSize="9"
        fontWeight="700"
        fill={cor}
      >
        {label}
      </text>
    </g>
  );
}

export function WirePath({ d, color, width = 4, dashed = false }: { d: string; color: string; width?: number; dashed?: boolean }) {
  return <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? "9 5" : undefined} />;
}

/** Ponto de derivação: só onde os condutores estão ligados. */
export function Junction({ x, y, color }: { x: number; y: number; color: string }) {
  return <circle cx={x} cy={y} r="4.5" fill={color} stroke="#fff" strokeWidth="1.2" />;
}

export function QdcChassis({ children }: { children: ReactNode }) {
  return (
    <g>
      <rect x="8" y="14" width="744" height="548" rx="6" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
      <rect x="56" y="28" width="622" height="516" rx="2" fill="#ffffff" stroke="#cbd5e1" />
      <rect x="82" y="133" width="566" height="14" rx="2" fill="#cbd5e1" stroke="#94a3b8" />
      <rect x="82" y="355" width="566" height="14" rx="2" fill="#cbd5e1" stroke="#94a3b8" />
      {children}
    </g>
  );
}
