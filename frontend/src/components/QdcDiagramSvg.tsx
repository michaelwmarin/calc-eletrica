"use client";

import { useRef, useState } from "react";

export interface ProtecaoGeral {
  potencia_instalada_w: number;
  potencia_demandada_w: number;
  fator_demanda_medio: number;
  corrente_demandada_a: number;
  disjuntor_geral_a: number;
  disjuntor_geral_polos: number;
  disjuntor_geral_curva: string;
  cabo_entrada_mm2: number;
  cabo_entrada_minimo_mm2?: number;
  cabo_entrada_manual_mm2?: number | null;
  cabo_entrada_pe_mm2?: number;
  distancia_entrada_m?: number;
  queda_tensao_entrada_pct?: number;
  alerta_entrada?: string | null;
  idr_polos: number;
  idr_corrente_a: number;
  idr_sensibilidade_ma: number;
  idr_necessario: boolean;
  dps_classe: string;
  dps_uc_v: number;
  dps_in_ka: number;
  dps_modulos: number;
  modulos_ocupados: number;
  reserva_minima_modulos: number;
  quadro_din_recomendado: number;
  modulos_livres: number;
  nota_concessionaria: string;
}

export interface CircuitoQdc {
  id: string;
  nome: string;
  cabo_mm2: number;
  cabo_pe_mm2: number;
  disjuntor_a: number;
  curva: string;
  polos: number;
  exige_dr: boolean;
  fases_alocadas: string[];
}

type RailSlot =
  | { kind: "circ"; data: CircuitoQdc; idx: number }
  | { kind: "res"; idx: number };

const COR_FASE: Record<string, string> = {
  R: "#dc2626",
  S: "#d97706",
  T: "#4f46e5",
};

const LABEL_SISTEMA: Record<string, string> = {
  monofasico: "Monofásico",
  bifasico: "Bifásico",
  trifasico: "Trifásico",
};

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function railModSum(rail: RailSlot[]): number {
  return rail.reduce((acc, s) => acc + (s.kind === "circ" ? s.data.polos : 1), 0);
}

function packIntoRails(circuitos: CircuitoQdc[], reservasQtd: number, cap: number): RailSlot[][] {
  const rails: RailSlot[][] = [];
  let current: RailSlot[] = [];
  let used = 0;

  circuitos.forEach((c, idx) => {
    const p = Math.max(1, c.polos);
    if (current.length > 0 && used + p > cap) {
      rails.push(current);
      current = [];
      used = 0;
    }
    current.push({ kind: "circ", data: c, idx: idx + 1 });
    used += p;
  });

  for (let i = 0; i < reservasQtd; i++) {
    if (current.length > 0 && used + 1 > cap) {
      rails.push(current);
      current = [];
      used = 0;
    }
    current.push({ kind: "res", idx: i + 1 });
    used += 1;
  }

  if (current.length > 0) {
    rails.push(current);
  }
  return rails;
}

function Screw({ cx, cy, r = 3.2, dark = false }: { cx: number; cy: number; r?: number; dark?: boolean }) {
  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={dark ? "#1e293b" : "#cbd5e1"}
        stroke={dark ? "#475569" : "#64748b"}
        strokeWidth={0.8}
      />
      <line
        x1={cx - r * 0.58}
        y1={cy}
        x2={cx + r * 0.58}
        y2={cy}
        stroke={dark ? "#94a3b8" : "#475569"}
        strokeWidth={0.9}
        strokeLinecap="round"
      />
    </g>
  );
}

function BrassScrew({ cx, cy, r = 3.1 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#d4a017" stroke="#78520a" strokeWidth={0.7} />
      <line
        x1={cx - r * 0.55}
        y1={cy - r * 0.25}
        x2={cx + r * 0.55}
        y2={cy + r * 0.25}
        stroke="#4b3204"
        strokeWidth={0.9}
        strokeLinecap="round"
      />
    </g>
  );
}

function LabelPill({
  x,
  y,
  text,
  width,
  bg,
  fg,
  border,
}: {
  x: number;
  y: number;
  text: string;
  width: number;
  bg: string;
  fg: string;
  border: string;
}) {
  return (
    <g>
      <rect x={x - width / 2} y={y} width={width} height={18} rx={4} fill={bg} stroke={border} strokeWidth={1} />
      <text
        x={x}
        y={y + 12.2}
        textAnchor="middle"
        fill={fg}
        fontSize={9}
        fontWeight="700"
        letterSpacing="0.04em"
        fontFamily={FONT}
      >
        {text}
      </text>
    </g>
  );
}

function fmtBr(val: number, minFrac = 0, maxFrac = 2): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(val);
}

export function QdcDiagramSvg({
  circuitos,
  protecaoGeral,
  nomeObra,
  sistema,
}: {
  circuitos: CircuitoQdc[];
  protecaoGeral: ProtecaoGeral;
  nomeObra: string;
  sistema?: string;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tema, setTema] = useState<"realista" | "escuro">("realista");
  const isReal = tema === "realista";

  const sistemaNorm =
    sistema ??
    (protecaoGeral.disjuntor_geral_polos === 1
      ? "monofasico"
      : protecaoGeral.disjuntor_geral_polos === 2
        ? "bifasico"
        : "trifasico");

  const fasesAtivas =
    sistemaNorm === "monofasico"
      ? ["R"]
      : sistemaNorm === "bifasico"
        ? ["R", "S"]
        : ["R", "S", "T"];

  const peEntrada = protecaoGeral.cabo_entrada_pe_mm2 ?? protecaoGeral.cabo_entrada_mm2;
  const reservasQtd = Math.max(0, protecaoGeral.modulos_livres);
  const totalCircMods = circuitos.reduce((s, c) => s + Math.max(1, c.polos), 0) + reservasQtd;

  const targetRails =
    totalCircMods <= 12
      ? 1
      : totalCircMods <= 28
        ? 2
        : totalCircMods <= 45
          ? 3
          : 4;

  let railCap = Math.max(12, Math.ceil(Math.max(1, totalCircMods) / targetRails));
  let circRails = packIntoRails(circuitos, reservasQtd, railCap);
  while (circRails.length > targetRails && railCap < 18) {
    railCap += 1;
    circRails = packIntoRails(circuitos, reservasQtd, railCap);
  }
  if (circRails.length === 0) {
    circRails = [[]];
  }

  const maxRailMods = Math.max(10, ...circRails.map(railModSum));
  const modW = maxRailMods >= 16 ? 52 : maxRailMods >= 15 ? 55 : 58;
  const modGap = 3;
  const railInnerW = maxRailMods * modW + Math.max(0, maxRailMods - 1) * modGap;

  const railLeft = 78;
  const rightGutterPad = 52;
  const totalWidth = Math.max(760, railLeft + railInnerW + rightGutterPad);
  const railRight = railLeft + railInnerW;
  const rightGutterX = totalWidth - 30;

  // Coordenadas verticais — Trilho 1 (Proteções Gerais)
  const protTopY = 86;
  const protH = 136;
  const protBotY = protTopY + protH;

  // Posição horizontal das proteções gerais no Trilho 1 (Geral -> DPS -> IDR)
  const geralPolos = Math.max(1, protecaoGeral.disjuntor_geral_polos);
  const dpsModulos = Math.max(1, protecaoGeral.dps_modulos);
  const idrPolos = protecaoGeral.idr_necessario ? Math.max(1, protecaoGeral.idr_polos) : 0;

  const geralW = Math.max(geralPolos * modW, 74);
  const dpsW = Math.max(dpsModulos * modW, 64);
  const idrW = idrPolos > 0 ? Math.max(idrPolos * modW, 88) : 0;

  const protCount = idrPolos > 0 ? 3 : 2;
  const protTotalW = geralW + dpsW + idrW;
  const freeProtSpace = Math.max(48, railInnerW - protTotalW);
  const protGap = Math.min(110, Math.floor((freeProtSpace - 44) / Math.max(1, protCount - 1)));
  const protGroupW = protTotalW + protGap * (protCount - 1);
  const protStartX = railLeft + Math.max(18, Math.floor((railInnerW - protGroupW) / 2));

  const geralX = protStartX;
  const dpsX = geralX + geralW + protGap;
  const idrX = dpsX + dpsW + protGap;

  // Trilhos dos circuitos (Trilho 2, 3, ...)
  const firstCircTopY = protBotY + 86;
  const circH = 144;
  const circRowGap = 48;

  const lastCircBotY = firstCircTopY + circRails.length * circH + Math.max(0, circRails.length - 1) * circRowGap;

  // Barramentos inferiores (Neutro e Terra)
  const nBarY = lastCircBotY + 52;
  const peBarY = nBarY + 50;
  const svgH = peBarY + 42;

  const nBarStartX = railLeft + 18;
  const nBarLen = Math.min(railInnerW - 36, Math.max(320, maxRailMods * 42));
  const nScrews = Math.max(8, Math.min(20, Math.floor(nBarLen / 30)));

  const peBarStartX = railLeft + 18;
  const peBarLen = Math.min(railInnerW - 36, Math.max(320, maxRailMods * 42));
  const peScrews = Math.max(8, Math.min(20, Math.floor(peBarLen / 30)));

  const ocupacaoPct =
    protecaoGeral.quadro_din_recomendado > 0
      ? Math.min(100, Math.round((protecaoGeral.modulos_ocupados / protecaoGeral.quadro_din_recomendado) * 100))
      : 0;

  // Paleta (Realista vs Escuro)
  const pal = isReal
    ? {
        cabinetBorder: "#cbd5e1",
        cabinetInner: "#e2e8f0",
        pillBg: "#0f172a",
        pillFg: "#f8fafc",
        pillBorder: "#334155",
        railLabel: "#475569",
        circBodyStroke: "#94a3b8",
        circTextMain: "#0f172a",
        circTextSub: "#475569",
        circTextPe: "#15803d",
        resFill: "#e2e8f0",
        resStroke: "#94a3b8",
        resText: "#64748b",
        infoText: "#334155",
        nTrack: "#0284c7",
        peTrack: "#16a34a",
      }
    : {
        cabinetBorder: "#1e293b",
        cabinetInner: "#1e293b",
        pillBg: "#1e293b",
        pillFg: "#f8fafc",
        pillBorder: "#475569",
        railLabel: "#94a3b8",
        circBodyStroke: "#475569",
        circTextMain: "#f8fafc",
        circTextSub: "#cbd5e1",
        circTextPe: "#86efac",
        resFill: "#0b1220",
        resStroke: "#334155",
        resText: "#64748b",
        infoText: "#cbd5e1",
        nTrack: "#0369a1",
        peTrack: "#15803d",
      };

  const prefix = isReal ? "qdc-r" : "qdc-d";

  // Canais de fiação (canaleta esquerda)
  const trunkPhaseX = (i: number) => 22 + i * 6;
  const neutralTrunkX = 50;
  const peTrunkX = 62;

  function downloadSvg() {
    if (!svgRef.current) return;
    const serialized = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qdc-${nomeObra.toLowerCase().replace(/\s+/g, "-")}-${tema}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20">
      {/* Cabeçalho */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-400">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <line x1="7" y1="9" x2="17" y2="9" />
              <line x1="7" y1="15" x2="17" y2="15" />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-white">Diagrama Visual do Quadro</h3>
              <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-300">
                QDC {protecaoGeral.quadro_din_recomendado} DIN
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                {LABEL_SISTEMA[sistemaNorm] ?? sistemaNorm}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                {circRails.length + 1} trilhos
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {protecaoGeral.modulos_ocupados} módulos ocupados • {protecaoGeral.modulos_livres} livres (reserva mín.{" "}
              {protecaoGeral.reserva_minima_modulos}) • Passe o mouse nos disjuntores para ver o circuito
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Ocupação */}
          <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5">
            <span className="text-[11px] text-slate-400">Ocupação</span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${ocupacaoPct > 85 ? "bg-amber-400" : "bg-blue-500"}`}
                style={{ width: `${ocupacaoPct}%` }}
              />
            </div>
            <span className="font-mono text-[11px] font-semibold text-slate-200">{ocupacaoPct}%</span>
          </div>

          {/* Seletor de Estilo */}
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTema("realista")}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                isReal ? "bg-slate-200 text-slate-900" : "text-slate-400 hover:text-white"
              }`}
            >
              Realista
            </button>
            <button
              type="button"
              onClick={() => setTema("escuro")}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                !isReal ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Escuro
            </button>
          </div>

          {/* Baixar SVG */}
          <button
            type="button"
            onClick={downloadSvg}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:border-slate-600 hover:bg-slate-700"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Baixar SVG
          </button>
        </div>
      </div>

      {/* Área do Quadro */}
      <div
        className="overflow-x-auto rounded-xl border border-slate-800/90 bg-slate-950 p-3 sm:p-4"
        style={{
          backgroundImage: "radial-gradient(rgba(51,65,85,0.4) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      >
        <svg
          ref={svgRef}
          width={totalWidth}
          height={svgH}
          viewBox={`0 0 ${totalWidth} ${svgH}`}
          xmlns="http://www.w3.org/2000/svg"
          className="mx-auto block h-auto w-full"
          style={{
            minWidth: `${Math.min(totalWidth, 700)}px`,
            maxWidth: `${Math.max(totalWidth, 1040)}px`,
          }}
        >
          <defs>
            <linearGradient id={`${prefix}-cabinet`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isReal ? "#f8fafc" : "#0b1220"} />
              <stop offset="100%" stopColor={isReal ? "#e2e8f0" : "#060b14"} />
            </linearGradient>
            <linearGradient id={`${prefix}-din`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="28%" stopColor="#cbd5e1" />
              <stop offset="70%" stopColor="#64748b" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <linearGradient id={`${prefix}-geral`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isReal ? "#334155" : "#1e3a8a"} />
              <stop offset="100%" stopColor={isReal ? "#0f172a" : "#172554"} />
            </linearGradient>
            <linearGradient id={`${prefix}-dps`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isReal ? "#16a34a" : "#14532d"} />
              <stop offset="100%" stopColor={isReal ? "#15803d" : "#052e16"} />
            </linearGradient>
            <linearGradient id={`${prefix}-idr`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isReal ? "#ffffff" : "#064e3b"} />
              <stop offset="100%" stopColor={isReal ? "#e2e8f0" : "#022c22"} />
            </linearGradient>
            <linearGradient id={`${prefix}-circ`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isReal ? "#ffffff" : "#1e293b"} />
              <stop offset="100%" stopColor={isReal ? "#e5e7eb" : "#0f172a"} />
            </linearGradient>
            <linearGradient id={`${prefix}-brass`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5d061" />
              <stop offset="50%" stopColor="#d4a017" />
              <stop offset="100%" stopColor="#9c700c" />
            </linearGradient>
          </defs>

          {/* Carcaça do Quadro */}
          <rect x={2} y={2} width={totalWidth - 4} height={svgH - 4} rx={14} fill={`url(#${prefix}-cabinet)`} stroke={pal.cabinetBorder} strokeWidth={2.5} />
          <rect x={11} y={11} width={totalWidth - 22} height={svgH - 22} rx={9} fill="none" stroke={pal.cabinetInner} strokeWidth={1.2} />
          {/* Parafusos de fixação da carcaça */}
          <Screw cx={20} cy={20} r={4} dark={!isReal} />
          <Screw cx={totalWidth - 20} cy={20} r={4} dark={!isReal} />
          <Screw cx={20} cy={svgH - 20} r={4} dark={!isReal} />
          <Screw cx={totalWidth - 20} cy={svgH - 20} r={4} dark={!isReal} />

          {/* Faixa superior técnica */}
          <text x={36} y={26} fill={pal.infoText} fontSize={10} fontWeight="700" fontFamily={FONT}>
            {nomeObra.toUpperCase()} — QDC {protecaoGeral.quadro_din_recomendado} DIN • Entrada {fmtBr(protecaoGeral.cabo_entrada_mm2, 0, 1)} mm² (PE {fmtBr(peEntrada, 0, 1)} mm²)
          </text>
          <text x={totalWidth - 34} y={26} textAnchor="end" fill={pal.railLabel} fontSize={9.5} fontWeight="700" fontFamily={FONT}>
            {LABEL_SISTEMA[sistemaNorm]?.toUpperCase() ?? sistemaNorm.toUpperCase()} • {fasesAtivas.join("/")} + N + PE
          </text>

          {/* Etiquetas do Trilho 1 (acima dos módulos) */}
          <LabelPill x={geralX + geralW / 2} y={40} width={Math.max(106, geralW - 6)} text="DISJUNTOR GERAL" bg={pal.pillBg} fg={pal.pillFg} border={pal.pillBorder} />
          <LabelPill x={dpsX + dpsW / 2} y={40} width={Math.max(66, dpsW - 10)} text="DPS" bg={isReal ? "#15803d" : pal.pillBg} fg="#ffffff" border={isReal ? "#166534" : "#22c55e"} />
          {idrPolos > 0 && (
            <LabelPill x={idrX + idrW / 2} y={40} width={Math.max(82, idrW - 10)} text="IDR (DR)" bg={isReal ? "#0f766e" : pal.pillBg} fg="#ffffff" border={isReal ? "#115e59" : "#14b8a6"} />
          )}

          {/* Trilho DIN 1 */}
          <rect x={railLeft - 12} y={protTopY + 56} width={railInnerW + 24} height={24} rx={3} fill={`url(#${prefix}-din)`} stroke="#475569" strokeWidth={0.8} />
          <Screw cx={railLeft - 4} cy={protTopY + 68} r={3.2} />
          <Screw cx={railRight + 4} cy={protTopY + 68} r={3.2} />

          {/* ==== FIAÇÃO TRILHO 1 (Geral -> DPS -> IDR -> Barramentos) ==== */}
          {fasesAtivas.map((fase, i) => {
            const cor = COR_FASE[fase] ?? "#dc2626";
            const gX = geralX + ((i + 0.5) * geralW) / Math.max(1, geralPolos);
            const gap1X = geralX + geralW + protGap * 0.5 + (i - (fasesAtivas.length - 1) / 2) * 5;
            const yBot = protBotY + 9 + i * 5;
            const yTop = protTopY - 9 - i * 5;
            const dX = dpsX + (((i % dpsModulos) + 0.5) * dpsW) / dpsModulos;
            const idrInX = idrPolos > 0 ? idrX + (((i % idrPolos) + 0.5) * idrW) / idrPolos : dX;
            const dropY = protBotY + 30 + i * 5;
            const tx = trunkPhaseX(i);

            return (
              <g key={`f1-${fase}`}>
                {/* Entrada superior no Disjuntor Geral */}
                <path d={`M ${gX} 61 L ${gX} ${protTopY}`} stroke={cor} strokeWidth={3} strokeLinecap="round" fill="none" />
                <circle cx={gX} cy={61} r={2.5} fill={cor} />

                {/* Saída de baixo do Geral -> sobe no vão -> topo do DPS -> topo do IDR */}
                <path
                  d={`M ${gX} ${protBotY} L ${gX} ${yBot} L ${gap1X} ${yBot} L ${gap1X} ${yTop} L ${idrInX} ${yTop} L ${idrInX} ${protTopY}`}
                  stroke={cor}
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                  fill="none"
                />
                {/* Derivação vertical para o DPS */}
                <line x1={dX} y1={yTop} x2={dX} y2={protTopY} stroke={cor} strokeWidth={2.2} />
                <circle cx={dX} cy={yTop} r={2.2} fill={cor} />

                {/* Saída do IDR (ou Geral) descendo para a canaleta esquerda */}
                {idrPolos > 0 && (
                  <>
                    <path
                      d={`M ${idrInX} ${protBotY} L ${idrInX} ${dropY} L ${tx} ${dropY} L ${tx} ${firstCircTopY - 12 - i * 5}`}
                      stroke={cor}
                      strokeWidth={2.4}
                      strokeLinejoin="round"
                      fill="none"
                    />
                    {/* Alimentação vertical das barras de fase em cada trilho de circuitos */}
                    {circRails.length > 1 && (
                      <line
                        x1={tx}
                        y1={firstCircTopY - 12 - i * 5}
                        x2={tx}
                        y2={firstCircTopY + (circRails.length - 1) * (circH + circRowGap) - 12 - i * 5}
                        stroke={cor}
                        strokeWidth={2.2}
                      />
                    )}
                  </>
                )}
              </g>
            );
          })}

          {/* Cabo Neutro (IDR -> Barramento Neutro via canaleta esquerda) */}
          <path
            d={`M ${idrPolos > 0 ? idrX + idrW - 14 : geralX + geralW - 14} ${protBotY} L ${idrPolos > 0 ? idrX + idrW - 14 : geralX + geralW - 14} ${protBotY + 46} L ${neutralTrunkX} ${protBotY + 46} L ${neutralTrunkX} ${nBarY} L ${nBarStartX} ${nBarY}`}
            stroke="#0284c7"
            strokeWidth={2.6}
            strokeLinejoin="round"
            fill="none"
          />

          {/* Cabo Terra verde-amarelo (DPS -> canaleta direita -> Barramento Terra) */}
          <g>
            <path
              d={`M ${dpsX + dpsW / 2} ${protBotY} L ${dpsX + dpsW / 2} ${protBotY + 21} L ${rightGutterX} ${protBotY + 21} L ${rightGutterX} ${peBarY} L ${peBarStartX + peBarLen} ${peBarY}`}
              stroke="#16a34a"
              strokeWidth={3}
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d={`M ${dpsX + dpsW / 2} ${protBotY} L ${dpsX + dpsW / 2} ${protBotY + 21} L ${rightGutterX} ${protBotY + 21} L ${rightGutterX} ${peBarY} L ${peBarStartX + peBarLen} ${peBarY}`}
              stroke="#facc15"
              strokeWidth={2.2}
              strokeDasharray="6 6"
              strokeLinejoin="round"
              fill="none"
            />
          </g>

          {/* ==== DISJUNTOR GERAL ==== */}
          <g transform={`translate(${geralX}, ${protTopY})`}>
            <title>{`Disjuntor Geral ${geralPolos}P ${protecaoGeral.disjuntor_geral_curva}${protecaoGeral.disjuntor_geral_a} | Cabo ${fmtBr(protecaoGeral.cabo_entrada_mm2, 0, 1)} mm² (PE ${fmtBr(peEntrada, 0, 1)} mm²) | Id: ${fmtBr(protecaoGeral.corrente_demandada_a, 2, 2)}A`}</title>
            <rect width={geralW} height={protH} rx={7} fill={`url(#${prefix}-geral)`} stroke={isReal ? "#0f172a" : "#60a5fa"} strokeWidth={1.6} />
            {Array.from({ length: geralPolos }, (_, p) => {
              const sx = ((p + 0.5) * geralW) / geralPolos;
              return (
                <g key={`gs-${p}`}>
                  <Screw cx={sx} cy={9} dark />
                  <Screw cx={sx} cy={protH - 9} dark />
                </g>
              );
            })}
            <text x={geralW / 2} y={29} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontWeight="700" fontFamily={FONT}>
              GERAL {geralPolos}P
            </text>
            <text x={geralW / 2} y={48} textAnchor="middle" fill="#ffffff" fontSize={16} fontWeight="800" fontFamily={FONT}>
              {protecaoGeral.disjuntor_geral_curva}{protecaoGeral.disjuntor_geral_a}
            </text>
            {/* Alavanca realista */}
            <rect x={14} y={56} width={geralW - 28} height={24} rx={4} fill="#020617" stroke="#475569" strokeWidth={0.8} />
            <rect x={19} y={60} width={geralW - 38} height={15} rx={3} fill={isReal ? "#111827" : "#ef4444"} stroke={isReal ? "#475569" : "#b91c1c"} strokeWidth={0.8} />
            <rect x={23} y={63} width={geralW - 46} height={3} rx={1.5} fill={isReal ? "#ef4444" : "#fca5a5"} />
            <text x={geralW / 2} y={97} textAnchor="middle" fill="#e2e8f0" fontSize={9.2} fontWeight="600" fontFamily={FONT}>
              {fmtBr(protecaoGeral.cabo_entrada_mm2, 0, 1)} mm²
            </text>
            <text x={geralW / 2} y={109} textAnchor="middle" fill="#93c5fd" fontSize={8} fontFamily={FONT}>
              PE {fmtBr(peEntrada, 0, 1)} mm²
            </text>
            <text x={geralW / 2} y={121} textAnchor="middle" fill="#94a3b8" fontSize={7.8} fontWeight="600" fontFamily={FONT}>
              Id {fmtBr(protecaoGeral.corrente_demandada_a, 2, 2)}A
            </text>
          </g>

          {/* ==== DPS (módulos individuais verdes lado a lado) ==== */}
          <g transform={`translate(${dpsX}, ${protTopY})`}>
            <title>{`DPS Classe ${protecaoGeral.dps_classe} • ${dpsModulos}× ${protecaoGeral.dps_uc_v}V / ${protecaoGeral.dps_in_ka}kA`}</title>
            {Array.from({ length: dpsModulos }, (_, p) => {
              const unitW = dpsW / dpsModulos;
              const ux = p * unitW;
              return (
                <g key={`dps-u-${p}`} transform={`translate(${ux}, 0)`}>
                  <rect
                    x={1}
                    y={0}
                    width={unitW - 2}
                    height={protH}
                    rx={6}
                    fill={`url(#${prefix}-dps)`}
                    stroke={isReal ? "#166534" : "#f59e0b"}
                    strokeWidth={1.3}
                  />
                  <Screw cx={unitW / 2} cy={9} dark={!isReal} />
                  <Screw cx={unitW / 2} cy={protH - 9} dark={!isReal} />
                  <text x={unitW / 2} y={32} textAnchor="middle" fill="#dcfce7" fontSize={9} fontWeight="800" fontFamily={FONT}>
                    DPS
                  </text>
                  <text x={unitW / 2} y={46} textAnchor="middle" fill="#bbf7d0" fontSize={7.8} fontWeight="600" fontFamily={FONT}>
                    Cl. {protecaoGeral.dps_classe}
                  </text>
                  {/* Cartucho com janela OK */}
                  <rect x={8} y={56} width={unitW - 16} height={32} rx={4} fill="#052e16" stroke="#166534" strokeWidth={0.8} />
                  <rect x={unitW / 2 - 12} y={64} width={24} height={14} rx={3} fill="#22c55e" />
                  <text x={unitW / 2} y={74} textAnchor="middle" fill="#052e16" fontSize={7.2} fontWeight="800" fontFamily={FONT}>
                    OK
                  </text>
                  <text x={unitW / 2} y={103} textAnchor="middle" fill="#ecfdf5" fontSize={8.5} fontWeight="700" fontFamily={FONT}>
                    {protecaoGeral.dps_uc_v}V
                  </text>
                  <text x={unitW / 2} y={116} textAnchor="middle" fill="#bbf7d0" fontSize={8} fontFamily={FONT}>
                    {protecaoGeral.dps_in_ka}kA
                  </text>
                </g>
              );
            })}
          </g>

          {/* ==== IDR / DR ==== */}
          {idrPolos > 0 && (
            <g transform={`translate(${idrX}, ${protTopY})`}>
              <title>{`IDR ${idrPolos}P ${protecaoGeral.idr_corrente_a}A / ${protecaoGeral.idr_sensibilidade_ma}mA`}</title>
              <rect
                width={idrW}
                height={protH}
                rx={7}
                fill={`url(#${prefix}-idr)`}
                stroke={isReal ? "#94a3b8" : "#34d399"}
                strokeWidth={1.6}
              />
              {Array.from({ length: idrPolos }, (_, p) => {
                const sx = ((p + 0.5) * idrW) / idrPolos;
                return (
                  <g key={`idr-s-${p}`}>
                    <Screw cx={sx} cy={9} dark={!isReal} />
                    <Screw cx={sx} cy={protH - 9} dark={!isReal} />
                  </g>
                );
              })}
              <text x={idrW / 2} y={29} textAnchor="middle" fill={isReal ? "#0f172a" : "#a7f3d0"} fontSize={8.8} fontWeight="800" fontFamily={FONT}>
                IDR {idrPolos}P
              </text>
              <text x={idrW / 2} y={46} textAnchor="middle" fill={isReal ? "#0f766e" : "#ecfdf5"} fontSize={12} fontWeight="800" fontFamily={FONT}>
                {protecaoGeral.idr_corrente_a}A / {protecaoGeral.idr_sensibilidade_ma}mA
              </text>
              {/* Alavanca do DR + Botão de Teste amarelo */}
              <rect x={12} y={56} width={idrW * 0.44} height={24} rx={4} fill={isReal ? "#1e293b" : "#052e16"} />
              <rect x={16} y={60} width={Math.max(18, idrW * 0.44 - 8)} height={15} rx={2.5} fill={isReal ? "#0f172a" : "#10b981"} />
              <rect x={idrW * 0.62} y={58} width={22} height={20} rx={4} fill="#facc15" stroke="#a16207" strokeWidth={1} />
              <text x={idrW * 0.62 + 11} y={71.5} textAnchor="middle" fill="#0f172a" fontSize={9.5} fontWeight="900" fontFamily={FONT}>
                T
              </text>
              <text x={idrW / 2} y={102} textAnchor="middle" fill={isReal ? "#334155" : "#6ee7b7"} fontSize={8.5} fontWeight="700" fontFamily={FONT}>
                Teste mensal
              </text>
              <text x={idrW / 2} y={116} textAnchor="middle" fill={isReal ? "#64748b" : "#a7f3d0"} fontSize={7.8} fontFamily={FONT}>
                Alta sensibilidade
              </text>
            </g>
          )}

          {/* Etiqueta dos Disjuntores dos Circuitos */}
          <LabelPill
            x={railLeft + railInnerW / 2}
            y={firstCircTopY - 42}
            width={202}
            text="DISJUNTORES DOS CIRCUITOS"
            bg={pal.pillBg}
            fg={pal.pillFg}
            border={pal.pillBorder}
          />

          {/* ==== TRILHOS DE CIRCUITOS (Trilho 2, 3, ...) ==== */}
          {circRails.map((rail, rIdx) => {
            const topY = firstCircTopY + rIdx * (circH + circRowGap);
            const botY = topY + circH;
            const totalRailMods = railModSum(rail);
            const actualW = totalRailMods * modW + Math.max(0, totalRailMods - 1) * modGap;
            const rowStartX = railLeft;
            let cursorX = rowStartX;

            return (
              <g key={`rail-${rIdx}`}>
                {/* Trilho DIN metálico */}
                <rect x={railLeft - 12} y={topY + 58} width={railInnerW + 24} height={24} rx={3} fill={`url(#${prefix}-din)`} stroke="#475569" strokeWidth={0.8} />
                <Screw cx={railLeft - 4} cy={topY + 70} r={3.2} />
                <Screw cx={railRight + 4} cy={topY + 70} r={3.2} />

                {/* Etiqueta lateral do trilho */}
                <text x={railRight + 16} y={topY + 73} fill={pal.railLabel} fontSize={7.8} fontWeight="700" fontFamily={FONT}>
                  T{rIdx + 2}
                </text>

                {/* Pente de fase horizontal alimentando este trilho */}
                {fasesAtivas.map((fase, fi) => {
                  const yBus = topY - 12 - fi * 5;
                  const tx = trunkPhaseX(fi);
                  const cor = COR_FASE[fase] ?? "#dc2626";
                  return (
                    <g key={`rb-${rIdx}-${fase}`}>
                      <path d={`M ${tx} ${yBus} L ${rowStartX + Math.max(40, actualW)} ${yBus}`} stroke={cor} strokeWidth={2.2} strokeLinecap="round" fill="none" />
                      <circle cx={tx} cy={yBus} r={2.3} fill={cor} />
                    </g>
                  );
                })}

                {/* Disjuntores e Reservas */}
                {rail.map((slot) => {
                  if (slot.kind === "res") {
                    const rx = cursorX;
                    cursorX += modW + modGap;
                    return (
                      <g key={`res-${rIdx}-${slot.idx}`} transform={`translate(${rx}, ${topY})`}>
                        <title>Espaço livre / reserva DIN (tampa cega)</title>
                        <rect
                          width={modW}
                          height={circH}
                          rx={5}
                          fill={pal.resFill}
                          stroke={pal.resStroke}
                          strokeWidth={1.1}
                          strokeDasharray="4 3"
                        />
                        <line x1={10} y1={14} x2={modW - 10} y2={14} stroke={pal.resStroke} strokeWidth={0.8} opacity={0.55} />
                        <line x1={10} y1={circH - 14} x2={modW - 10} y2={circH - 14} stroke={pal.resStroke} strokeWidth={0.8} opacity={0.55} />
                        <rect x={modW / 2 - 15} y={62} width={30} height={18} rx={4} fill={isReal ? "#cbd5e1" : "#1e293b"} />
                        <text x={modW / 2} y={74} textAnchor="middle" fill={pal.resText} fontSize={8} fontWeight="700" fontFamily={FONT}>
                          RES
                        </text>
                      </g>
                    );
                  }

                  const c = slot.data;
                  const p = Math.max(1, c.polos);
                  const w = p * modW + (p - 1) * modGap;
                  const cx = cursorX;
                  cursorX += w + modGap;

                  const fasesCirc = c.fases_alocadas.length > 0 ? c.fases_alocadas : [fasesAtivas[0]];
                  const corFase = COR_FASE[fasesCirc[0]] ?? "#3b82f6";

                  return (
                    <g key={c.id}>
                      {/* Derivação de fase do pente até o borne superior */}
                      {fasesCirc.map((fase, fi) => {
                        const px = cx + ((fi + 0.5) * w) / fasesCirc.length;
                        const yIdx = Math.max(0, fasesAtivas.indexOf(fase));
                        const yBus = topY - 12 - yIdx * 5;
                        const cor = COR_FASE[fase] ?? corFase;
                        return (
                          <g key={`cw-${c.id}-${fase}`}>
                            <line x1={px} y1={yBus} x2={px} y2={topY} stroke={cor} strokeWidth={1.9} />
                            <circle cx={px} cy={yBus} r={2} fill={cor} />
                          </g>
                        );
                      })}

                      <g transform={`translate(${cx}, ${topY})`}>
                        <title>{`C${slot.idx} — ${c.nome} | ${p}P ${c.curva}${c.disjuntor_a} | ${fmtBr(c.cabo_mm2, 0, 1)} mm² (PE ${c.cabo_pe_mm2} mm²) | Fase ${fasesCirc.join("+")}${c.exige_dr ? " | DR 30mA" : ""}`}</title>
                        <rect
                          width={w}
                          height={circH}
                          rx={5}
                          fill={`url(#${prefix}-circ)`}
                          stroke={pal.circBodyStroke}
                          strokeWidth={1.2}
                        />
                        {/* Faixa superior colorida da fase */}
                        <rect x={1} y={1} width={w - 2} height={4} rx={2} fill={corFase} />

                        {/* Bornes superior e inferior */}
                        {Array.from({ length: p }, (_, pi) => {
                          const sx = ((pi + 0.5) * w) / p;
                          return (
                            <g key={`sc-${pi}`}>
                              <Screw cx={sx} cy={12} r={2.8} dark={!isReal} />
                              <Screw cx={sx} cy={circH - 9} r={2.8} dark={!isReal} />
                            </g>
                          );
                        })}

                        {/* Identificação sem sobreposição */}
                        <text x={w / 2} y={29} textAnchor="middle" fill={pal.circTextMain} fontSize={8.8} fontWeight="800" fontFamily={FONT}>
                          C{slot.idx} • {p}P
                        </text>
                        <text x={w / 2} y={44} textAnchor="middle" fill={isReal ? "#0369a1" : "#38bdf8"} fontSize={12} fontWeight="800" fontFamily={FONT}>
                          {c.curva}{c.disjuntor_a}
                        </text>

                        {/* Alavanca DIN */}
                        <rect x={8} y={51} width={w - 16} height={24} rx={3.5} fill="#0f172a" />
                        <rect x={12} y={55.5} width={w - 24} height={15} rx={2} fill={corFase} />
                        <rect x={14} y={57.5} width={w - 28} height={3} rx={1} fill="#ffffff" fillOpacity={0.35} />

                        {/* Faixa exclusiva para selo DR */}
                        {c.exige_dr && (
                          <g>
                            <rect x={w / 2 - 14} y={81} width={28} height={12} rx={3} fill="#059669" />
                            <text x={w / 2} y={89.7} textAnchor="middle" fill="#ffffff" fontSize={7.2} fontWeight="800" fontFamily={FONT}>
                              DR
                            </text>
                          </g>
                        )}

                        {/* Bitola, PE e Fase */}
                        <text x={w / 2} y={107} textAnchor="middle" fill={pal.circTextMain} fontSize={8.6} fontWeight="700" fontFamily={FONT}>
                          {fmtBr(c.cabo_mm2, 0, 1)} mm²
                        </text>
                        <text x={w / 2} y={118} textAnchor="middle" fill={pal.circTextPe} fontSize={7.3} fontWeight="600" fontFamily={FONT}>
                          PE {fmtBr(c.cabo_pe_mm2, 0, 1)}
                        </text>
                        <text x={w / 2} y={130} textAnchor="middle" fill={corFase} fontSize={8} fontWeight="800" fontFamily={FONT}>
                          {fasesCirc.join("+")}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* Indicação de retorno N/PE da esquerda do trilho até os barramentos */}
                <circle cx={neutralTrunkX} cy={botY - 9} r={2.2} fill="#0284c7" opacity={0.75} />
                <line x1={railLeft - 4} y1={botY - 9} x2={neutralTrunkX} y2={botY - 9} stroke="#0284c7" strokeWidth={1.6} opacity={0.6} />
                <circle cx={peTrunkX} cy={botY - 3} r={2.2} fill="#16a34a" opacity={0.75} />
                <line x1={railLeft - 4} y1={botY - 3} x2={peTrunkX} y2={botY - 3} stroke="#16a34a" strokeWidth={1.6} opacity={0.6} />
              </g>
            );
          })}

          {/* Linhas tronco verticais de Neutro e PE até os barramentos inferiores */}
          <line x1={neutralTrunkX} y1={firstCircTopY + circH - 9} x2={neutralTrunkX} y2={nBarY} stroke="#0284c7" strokeWidth={2.2} />
          <line x1={peTrunkX} y1={firstCircTopY + circH - 3} x2={peTrunkX} y2={peBarY} stroke="#16a34a" strokeWidth={2.2} />
          <line x1={peTrunkX} y1={firstCircTopY + circH - 3} x2={peTrunkX} y2={peBarY} stroke="#facc15" strokeWidth={1.5} strokeDasharray="5 5" />

          {/* Chicote curvo de cabos azuis entrando no Barramento Neutro */}
          {[0, 1, 2, 3].map((k) => (
            <path
              key={`nh-${k}`}
              d={`M ${neutralTrunkX} ${nBarY - 22 + k * 6} Q ${neutralTrunkX + 6} ${nBarY - 2 + k * 1.5} ${nBarStartX + 12 + k * 24} ${nBarY}`}
              stroke={k % 2 === 0 ? "#0284c7" : "#38bdf8"}
              strokeWidth={1.8}
              fill="none"
            />
          ))}

          {/* Chicote curvo de cabos verde-amarelos entrando no Barramento Terra */}
          {[0, 1, 2, 3].map((k) => {
            const d = `M ${peTrunkX} ${peBarY - 22 + k * 6} Q ${peTrunkX + 6} ${peBarY - 2 + k * 1.5} ${peBarStartX + 12 + k * 24} ${peBarY}`;
            return (
              <g key={`ph-${k}`}>
                <path d={d} stroke="#16a34a" strokeWidth={2.2} fill="none" />
                <path d={d} stroke="#facc15" strokeWidth={1.4} strokeDasharray="4 4" fill="none" />
              </g>
            );
          })}

          {/* ==== BARRAMENTO NEUTRO (Latão + Suporte Azul) ==== */}
          <g>
            <rect x={nBarStartX - 6} y={nBarY - 12} width={nBarLen + 12} height={24} rx={5} fill="#0c4a6e" stroke="#0284c7" strokeWidth={1.2} />
            <rect x={nBarStartX} y={nBarY - 6} width={nBarLen} height={12} rx={2.5} fill={`url(#${prefix}-brass)`} stroke="#78520a" strokeWidth={0.8} />
            {Array.from({ length: nScrews }, (_, i) => (
              <BrassScrew key={`nb-${i}`} cx={nBarStartX + 12 + (i * (nBarLen - 24)) / Math.max(1, nScrews - 1)} cy={nBarY} />
            ))}
            <LabelPill x={nBarStartX + nBarLen + 92} y={nBarY - 9} width={156} text="BARRAMENTO NEUTRO" bg="#0369a1" fg="#ffffff" border="#0284c7" />
          </g>

          {/* ==== BARRAMENTO TERRA (Latão + Suporte Verde) ==== */}
          <g>
            <rect x={peBarStartX - 6} y={peBarY - 12} width={peBarLen + 12} height={24} rx={5} fill="#14532d" stroke="#16a34a" strokeWidth={1.2} />
            <rect x={peBarStartX} y={peBarY - 6} width={peBarLen} height={12} rx={2.5} fill={`url(#${prefix}-brass)`} stroke="#78520a" strokeWidth={0.8} />
            {Array.from({ length: peScrews }, (_, i) => (
              <BrassScrew key={`pb-${i}`} cx={peBarStartX + 12 + (i * (peBarLen - 24)) / Math.max(1, peScrews - 1)} cy={peBarY} />
            ))}
            <LabelPill x={peBarStartX + peBarLen + 92} y={peBarY - 9} width={156} text="BARRAMENTO TERRA" bg="#15803d" fg="#ffffff" border="#16a34a" />
          </g>
        </svg>
      </div>

      {/* Legenda */}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-400">
        {fasesAtivas.map((fase) => (
          <span key={fase} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COR_FASE[fase] }} />
            Fase {fase}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
          Neutro (N)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-yellow-300 bg-emerald-600" />
          Terra (PE)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded bg-emerald-600 px-1 py-0 text-[9px] font-bold text-white">DR</span>
          Proteção 30 mA
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-500 bg-slate-800" />
          Reserva (RES)
        </span>
      </div>
    </div>
  );
}
