"use client";

import type { ReactNode } from "react";
import type { WiringDiagram } from "@/data/diagrams";
import { FASE_COR } from "@/lib/format";
import { QDC_SPECS, type QdcSpec } from "./qdcSpecs";
import { BrassBusbar, DIN_POLE_WIDTH, DinBreaker, DinDps, DinDr, Junction, QdcChassis, WirePath, dinPoleX } from "./qdcPrimitives";

const CORES = [FASE_COR.R, FASE_COR.S, FASE_COR.T];
const COR_N = "#0284c7";
const COR_PE = "#16a34a";

const X_PE = 38;
const X_N = 700;
const Y_SUP = 84;
const Y_SUP_BASE = Y_SUP + 127;
const Y_INF = 302;
const Y_INF_BASE = Y_INF + 127;
const Y_SAIDA = 536;
const GERAL_X = 150;
const CIRC_X = 110;

/** Condutor de cada polo: índice da fase, "N" ou null (polo livre). */
type Polo = number | "N" | null;

function polosDr(spec: QdcSpec): Polo[][] {
  switch (spec.dr) {
    case "none":
      return [];
    case "groups":
      return [[0, "N"], [1, "N"]];
    case "4P":
      return [spec.phases === 3 ? [0, 1, 2, "N"] : [0, 1, null, "N"]];
    default:
      return [spec.phases === 2 ? [0, 1] : [0, "N"]];
  }
}

function polosDps(spec: QdcSpec): Polo[] {
  if (spec.dps === "none") return [];
  const fases = Array.from({ length: Number(spec.dps[0]) }, (_, i) => i);
  return spec.dps.endsWith("+N") ? [...fases, "N"] : fases;
}

export function QdcRealisticSvg({ variant, title, className = "" }: { variant: WiringDiagram["svgVariant"]; title: string; className?: string }) {
  const spec = QDC_SPECS[variant];
  const nomeFase = spec.phases === 3 ? ["R", "S", "T"] : spec.phases === 2 ? ["F1", "F2"] : ["F"];
  const rotulo = (p: Polo) => (p === null ? "-" : p === "N" ? "N" : nomeFase[p]);
  const fases = Array.from({ length: spec.phases }, (_, i) => i);

  // Disposição dos módulos no trilho superior
  const espaco = 16 + 8 * spec.phases;
  const dps = polosDps(spec);
  const temDr = spec.dr !== "none";
  const vaoGeral = GERAL_X + spec.generalPoles * DIN_POLE_WIDTH;
  const retaguardaX = vaoGeral + espaco;
  const vaoRetaguarda = retaguardaX + spec.phases * DIN_POLE_WIDTH;
  const dpsX = spec.dpsBackup ? vaoRetaguarda + espaco : retaguardaX;
  const drX = dps.length > 0 ? dpsX + dps.length * DIN_POLE_WIDTH + 12 : dpsX;
  const drs = polosDr(spec).map((polos, i) => ({ x: drX + i * (polos.length * DIN_POLE_WIDTH + 12), polos }));

  const yTopo = (fase: number) => 50 + 7 * (spec.phases - 1 - fase);
  const yTopoN = 38;
  const yBarra = (fase: number) => 250 + 9 * fase;

  const fios: ReactNode[] = [];
  const pontos: ReactNode[] = [];
  const fio = (key: string, d: string, color: string, extra?: { width?: number; dashed?: boolean }) =>
    fios.push(<WirePath key={key} d={d} color={color} {...extra} />);
  const ponto = (key: string, x: number, y: number, color: string) => pontos.push(<Junction key={key} x={x} y={y} color={color} />);

  /** Sobe da base de um disjuntor até a cota superior e desce nos polos de destino. */
  function subir(key: string, origemX: number, vaoX: number, fase: number, destinos: number[], derivacao: boolean) {
    if (destinos.length === 0) return;
    const ordem = spec.phases - 1 - fase;
    const x0 = dinPoleX(origemX, fase);
    const yBase = Y_SUP_BASE + 5 + 7 * ordem;
    const xSobe = vaoX + 12 + 8 * ordem;
    const ultimo = Math.max(...destinos);
    fio(`${key}-sobe-${fase}`, `M ${x0} ${Y_SUP_BASE} V ${yBase} H ${xSobe} V ${yTopo(fase)} H ${ultimo} V ${Y_SUP - 7}`, CORES[fase]);
    if (derivacao) ponto(`${key}-deriva-${fase}`, x0, yBase, CORES[fase]);
    destinos
      .filter((x) => x !== ultimo)
      .forEach((x) => {
        fio(`${key}-desce-${fase}-${x}`, `M ${x} ${yTopo(fase)} V ${Y_SUP - 7}`, CORES[fase]);
        ponto(`${key}-ponto-${fase}-${x}`, x, yTopo(fase), CORES[fase]);
      });
  }

  // Entrada
  fases.forEach((f) => fio(`entrada-${f}`, `M ${dinPoleX(GERAL_X, f)} 14 V ${Y_SUP - 7}`, CORES[f]));
  fio("entrada-n", `M ${X_N} 14 V 176`, COR_N);
  fio("entrada-pe", `M ${X_PE} 14 V 190`, COR_PE, { dashed: true });

  // Geral para DR e, em derivação, para o DPS
  const noDps = fases.map((f) => (dps.includes(f) ? [dinPoleX(dpsX, dps.indexOf(f))] : []));
  const noDr = fases.map((f) => drs.flatMap(({ x, polos }) => (polos.includes(f) ? [dinPoleX(x, polos.indexOf(f))] : [])));
  fases.forEach((f) => {
    if (spec.dpsBackup) {
      subir("ret", GERAL_X, vaoGeral, f, [dinPoleX(retaguardaX, f)], true);
      subir("dps", retaguardaX, vaoRetaguarda, f, noDps[f], false);
    } else {
      subir("sup", GERAL_X, vaoGeral, f, [...noDps[f], ...noDr[f]], !temDr);
    }
  });

  // Neutro de entrada do DR e do DPS
  const polosN = [
    ...(dps.includes("N") ? [dinPoleX(dpsX, dps.indexOf("N"))] : []),
    ...drs.flatMap(({ x, polos }) => (polos.includes("N") ? [dinPoleX(x, polos.indexOf("N"))] : [])),
  ];
  if (polosN.length > 0) {
    const primeiro = Math.min(...polosN);
    fio("n-sup", `M ${X_N} ${yTopoN} H ${primeiro} V ${Y_SUP - 7}`, COR_N);
    ponto("n-sup-origem", X_N, yTopoN, COR_N);
    polosN.filter((x) => x !== primeiro).forEach((x) => {
      fio(`n-sup-${x}`, `M ${x} ${yTopoN} V ${Y_SUP - 7}`, COR_N);
      ponto(`n-sup-ponto-${x}`, x, yTopoN, COR_N);
    });
  }

  // DPS para o PE
  if (dps.length > 0) {
    const yPe = 238;
    const xs = dps.map((_, i) => dinPoleX(dpsX, i));
    fio("dps-pe", `M ${xs[xs.length - 1]} ${Y_SUP_BASE} V ${yPe} H ${X_PE}`, COR_PE, { dashed: true });
    xs.slice(0, -1).forEach((x) => {
      fio(`dps-pe-${x}`, `M ${x} ${Y_SUP_BASE} V ${yPe}`, COR_PE, { dashed: true });
      ponto(`dps-pe-ponto-${x}`, x, yPe, COR_PE);
    });
    ponto("dps-pe-barra", X_PE, yPe, COR_PE);
  }

  // Barramentos de neutro
  const drsComN = drs.filter(({ polos }) => polos.includes("N"));
  const grupos = drsComN.length > 1;
  const barrasN =
    drsComN.length === 0
      ? [{ y: 176, h: 284, label: "BARRAMENTO N" }]
      : grupos
        ? [
            { y: 176, h: 72, label: "N PRÉ-DR" },
            { y: 284, h: 76, label: "N GRUPO A" },
            { y: 384, h: 76, label: "N GRUPO B" },
          ]
        : [
            { y: 176, h: 116, label: "N PRÉ-DR" },
            { y: 344, h: 116, label: "N PÓS-DR" },
          ];
  drsComN.forEach(({ x, polos }, i) => {
    const barra = barrasN[i + 1];
    const y = 230 - 10 * i;
    const xDesce = 660 + 9 * i;
    fio(`dr-n-${i}`, `M ${dinPoleX(x, polos.indexOf("N"))} ${Y_SUP_BASE} V ${y} H ${xDesce} V ${barra.y + 14} H ${X_N}`, COR_N);
    ponto(`dr-n-barra-${i}`, X_N, barra.y + 14, COR_N);
  });

  // Disjuntores dos circuitos
  const circuitos = spec.circuits.map((c, i) => {
    const polos = c.poles ?? 1;
    const x = spec.circuits.slice(0, i).reduce((acc, ant) => acc + (ant.poles ?? 1) * DIN_POLE_WIDTH + 6, CIRC_X);
    const w = polos * DIN_POLE_WIDTH;
    return { ...c, x, w, polos, neutro: c.neutral !== false, fases: polos === 1 ? [c.phase ?? i % spec.phases] : fases.slice(0, polos) };
  });
  const fimCircuitos = Math.max(...circuitos.map((c) => c.x + c.w));
  const barraLarga = spec.comb !== "none";
  fases.forEach((f) => {
    const descidas = circuitos.flatMap((c) => c.fases.flatMap((cf, p) => (cf === f ? [dinPoleX(c.x, p)] : [])));
    if (descidas.length === 0) return;
    const dr = drs.find(({ polos }) => polos.includes(f));
    const origem = dr ? dinPoleX(dr.x, dr.polos.indexOf(f)) : dinPoleX(GERAL_X, f);
    const y = yBarra(f);
    const xs = [...descidas, origem];
    const [min, max] = [Math.min(...xs), Math.max(...xs)];
    fio(`alim-${f}`, `M ${origem} ${Y_SUP_BASE} V ${y}`, CORES[f]);
    if (max > min) fio(`barra-${f}`, `M ${min} ${y} H ${max}`, CORES[f], { width: barraLarga ? 7 : 4 });
    if (origem > min && origem < max) ponto(`alim-ponto-${f}`, origem, y, CORES[f]);
    descidas.forEach((x) => {
      fio(`desce-${f}-${x}`, `M ${x} ${y} V ${Y_INF - 7}`, CORES[f]);
      if (x > min && x < max && x !== origem) ponto(`desce-ponto-${f}-${x}`, x, y, CORES[f]);
    });
  });

  // Saídas: fase, neutro e PE de cada circuito
  circuitos.forEach((c, i) => {
    c.fases.forEach((f, p) => fio(`saida-${i}-${p}`, `M ${dinPoleX(c.x, p)} ${Y_INF_BASE} V ${Y_SAIDA}`, CORES[f]));
  });
  const xsPe = circuitos.map((c) => c.x + 12);
  fio("pe-tronco", `M ${X_PE} 460 V 498 H ${Math.max(...xsPe)} V ${Y_SAIDA}`, COR_PE, { dashed: true });
  xsPe.slice(0, -1).forEach((x) => {
    fio(`pe-saida-${x}`, `M ${x} 498 V ${Y_SAIDA}`, COR_PE);
    ponto(`pe-ponto-${x}`, x, 498, COR_PE);
  });
  const troncosN = grupos ? drsComN.map(({ polos }, i) => ({ barra: barrasN[i + 1], fase: polos[0], i })) : [{ barra: barrasN[barrasN.length - 1], fase: null, i: 0 }];
  troncosN.forEach(({ barra, fase, i }) => {
    const xs = circuitos.filter((c) => c.neutro && (fase === null || c.fases.includes(fase as number))).map((c) => c.x + c.w - 12);
    if (xs.length === 0) return;
    const base = barra.y + barra.h;
    const y = 512 + (grupos ? 10 * (1 - i) - 2 : 0);
    const min = Math.min(...xs);
    const ultimaBarra = barra === barrasN[barrasN.length - 1];
    fio(
      `n-tronco-${i}`,
      ultimaBarra ? `M ${X_N} ${base} V ${y} H ${min} V ${Y_SAIDA}` : `M ${X_N} ${base - 10} H 684 V ${y} H ${min} V ${Y_SAIDA}`,
      COR_N,
    );
    if (!ultimaBarra) ponto(`n-tronco-barra-${i}`, X_N, base - 10, COR_N);
    xs.filter((x) => x !== min).forEach((x) => {
      fio(`n-saida-${i}-${x}`, `M ${x} ${y} V ${Y_SAIDA}`, COR_N);
      ponto(`n-ponto-${i}-${x}`, x, y, COR_N);
    });
  });

  return (
    <svg viewBox="0 0 760 600" role="img" aria-label={`Montagem do quadro: ${title}`} className={`h-auto w-full rounded-md border border-line bg-white ${className}`}>
      <QdcChassis>
        <BrassBusbar x={X_PE} y={190} height={270} side="PE" label="BARRAMENTO PE" />
        {barrasN.map((b) => (
          <BrassBusbar key={b.label} x={X_N} y={b.y} height={b.h} side="N" label={b.label} />
        ))}
        {fios}
        {pontos}

        <DinBreaker x={GERAL_X} y={Y_SUP} poles={spec.generalPoles} label={`${spec.generalRating} curva C`} />
        {spec.dpsBackup && <DinBreaker x={retaguardaX} y={Y_SUP} poles={spec.phases} label="C25 RETAGUARDA" />}
        {dps.length > 0 && <DinDps x={dpsX} y={Y_SUP} poles={dps.map(rotulo)} />}
        {drs.map(({ x, polos }) => (
          <DinDr key={x} x={x} y={Y_SUP} poles={polos.map(rotulo)} />
        ))}
        {circuitos.map((c) => (
          <DinBreaker key={c.x} x={c.x} y={Y_INF} poles={c.polos} label={c.label} />
        ))}

        {circuitos.map((c) => (
          <g key={`saida-${c.x}`}>
            <rect x={c.x + 4} y={Y_SAIDA} width={c.w - 8} height="17" rx="3" fill="#cbd5e1" stroke="#64748b" />
            <text x={c.x + c.w / 2} y={Y_SAIDA + 12} textAnchor="middle" fontSize="8" fontWeight="600" fill="#334155">SAÍDA</text>
          </g>
        ))}

        <g fontSize="10" fontWeight="600" fill="#475569">
          <text x={GERAL_X - 8} y={Y_SUP + 38} textAnchor="end">Disjuntor</text>
          <text x={GERAL_X - 8} y={Y_SUP + 51} textAnchor="end" dx="0">geral</text>
          <text x={fimCircuitos + 12} y={Y_INF + 44}>Disjuntores dos circuitos</text>
        </g>
      </QdcChassis>

      <g fontSize="10" fill="#334155">
        {[...fases.map((f) => [spec.phases === 1 ? "Fase" : `Fase ${nomeFase[f]}`, CORES[f]]), ["Neutro", COR_N], ["PE", COR_PE]].map(([label, cor], i) => (
          <g key={label} transform={`translate(${16 + i * 82} 582)`}>
            <rect x="0" y="-8" width="9" height="9" fill={cor} />
            <text x="14" y="0">{label}</text>
          </g>
        ))}
        <circle cx="500" cy="578" r="4" fill="#334155" />
        <text x="510" y="582">Ponto: condutores ligados entre si</text>
      </g>
    </svg>
  );
}
