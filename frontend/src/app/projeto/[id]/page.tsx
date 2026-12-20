"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { PhaseBalanceBar } from "@/components/PhaseBalanceBar";
import { QdcDiagramSvg, ProtecaoGeral, CircuitoQdc } from "@/components/QdcDiagramSvg";
import { ProjectReportActions } from "@/components/ProjectReportActions";

interface CircuitoCalc extends CircuitoQdc {
  comodo: string;
  descricao: string;
  tipo: "iluminacao" | "tug" | "tue";
  tensao_v: number;
  fator_potencia: number;
  distancia_m: number;
  fct: number;
  fca: number;
  corrente_projeto_a: number;
  iz_corrigido_a: number;
  queda_tensao_pct: number;
  potencia_w: number;
  alerta: string | null;
}

interface CaboCores {
  fase_m: number;
  neutro_m: number;
  pe_m: number;
  total_m: number;
}

interface CalcResponse {
  project_id: string;
  distancia_entrada_m?: number;
  nome_obra: string;
  sistema: string;
  tensao_nominal: number;
  protecao_geral: ProtecaoGeral;
  equilibrio: {
    carga_por_fase_w: Record<string, number>;
    desequilibrio_pct: number;
    status: string;
    circuitos: CircuitoCalc[];
  };
  lista_materiais: {
    cabos_metros: Record<string, number>;
    disjuntores: Record<string, number>;
    protecoes_qdc: Record<string, number>;
    quadro: string;
    alimentador?: {
      distancia_m: number;
      cabo_mm2: number;
      cabo_pe_mm2: number;
      composicao: string;
      itens_metros: Record<string, number>;
    };
    cabos_total_metros?: Record<string, number>;
    cabos_circuitos_cores?: Record<string, CaboCores>;
    cabos_total_cores?: Record<string, CaboCores>;
  };
}

interface TabelaRef {
  fct_pvc: { temp_c: number; fct: number }[];
  fca_feixe: { label: string; qtd: number; fca: number }[];
}

interface SugestaoComodo {
  iluminacao: { potencia_va: number; potencia_w: number; fator_potencia: number };
  tug: { quantidade_pontos: number; potencia_va: number; potencia_w: number; fator_potencia: number; detalhe: string };
}

function fmtNum(val: number, maxFrac = 1, minFrac = 0): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(val);
}

function fmtMetros(val: number): string {
  return fmtNum(val, 1, 0) + " m";
}

function fmtPct(val: number): string {
  return fmtNum(val, 2, 2) + "%";
}

function fmtBitola(label: string): string {
  return label.replace(/(\d)\.(\d)/g, "$1,$2");
}

function fmtProtecaoTexto(label: string): string {
  return label.replace(/A\/\s*/g, "A / ");
}

function ProjectPageContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<CalcResponse | null>(null);
  const [tabelas, setTabelas] = useState<TabelaRef | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [comodo, setComodo] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<"iluminacao" | "tug" | "tue">("tug");
  const [potencia, setPotencia] = useState(1200);
  const [tensao, setTensao] = useState(127);
  const [fp, setFp] = useState(0.92);
  const [distancia, setDistancia] = useState(15);
  const [polos, setPolos] = useState(1);
  const [fct, setFct] = useState(1.0);
  const [fca, setFca] = useState(1.0);
  const [exigeDr, setExigeDr] = useState(true);
  const [erro, setErro] = useState("");

  // Assistente por cômodo
  const [showAssistente, setShowAssistente] = useState(false);
  const [areaM2, setAreaM2] = useState(12);
  const [perimetroM, setPerimetroM] = useState(14);
  const [ambiente, setAmbiente] = useState<"seco" | "umido" | "banheiro">("seco");
  const [sugestao, setSugestao] = useState<SugestaoComodo | null>(null);

  const [copiado, setCopiado] = useState(false);
  const [modoCabos, setModoCabos] = useState<"total" | "circuitos">("total");
  const [distEntrada, setDistEntrada] = useState<string>("0");
  const [caboEntradaManual, setCaboEntradaManual] = useState<string>("");
  const [salvandoEntrada, setSalvandoEntrada] = useState(false);

  async function refresh() {
    try {
      const [calc, tab] = await Promise.all([
        apiFetch<CalcResponse>(`/v1/projects/${id}/calculate`),
        apiFetch<TabelaRef>("/v1/projects/tabelas-referencia"),
      ]);
      setData(calc);
      setDistEntrada(String(calc.distancia_entrada_m ?? calc.protecao_geral.distancia_entrada_m ?? 0));
      setCaboEntradaManual(calc.protecao_geral.cabo_entrada_manual_mm2 ? String(calc.protecao_geral.cabo_entrada_manual_mm2) : "");
      setTabelas(tab);
    } catch {
      router.push("/dashboard");
    }
  }

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const [calc, tab] = await Promise.all([
          apiFetch<CalcResponse>(`/v1/projects/${id}/calculate`),
          apiFetch<TabelaRef>("/v1/projects/tabelas-referencia"),
        ]);
        if (!active) return;
        setData(calc);
        setDistEntrada(String(calc.distancia_entrada_m ?? calc.protecao_geral.distancia_entrada_m ?? 0));
        setCaboEntradaManual(
          calc.protecao_geral.cabo_entrada_manual_mm2 ? String(calc.protecao_geral.cabo_entrada_manual_mm2) : ""
        );
        setTabelas(tab);
      } catch {
        if (active) router.push("/dashboard");
      }
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, [id, router]);

  function resetForm() {
    setEditingId(null);
    setComodo("");
    setNome("");
    setTipo("tug");
    setPotencia(1200);
    setTensao(127);
    setFp(0.92);
    setDistancia(15);
    setPolos(1);
    setFct(1.0);
    setFca(1.0);
    setExigeDr(true);
    setErro("");
  }

  function startEdit(c: CircuitoCalc) {
    setEditingId(c.id);
    setComodo(c.comodo);
    setNome(c.descricao);
    setTipo(c.tipo);
    setPotencia(c.potencia_w);
    setTensao(c.tensao_v);
    setFp(c.fator_potencia);
    setDistancia(c.distancia_m);
    setPolos(c.polos);
    setFct(c.fct);
    setFca(c.fca);
    setExigeDr(c.exige_dr);
    setErro("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSaveCircuit(e: FormEvent) {
    e.preventDefault();
    setErro("");
    const payload = {
      comodo,
      nome,
      tipo,
      potencia_w: Number(potencia),
      tensao_v: Number(tensao),
      fator_potencia: Number(fp),
      distancia_m: Number(distancia),
      polos: Number(polos),
      fct: Number(fct),
      fca: Number(fca),
      exige_dr: exigeDr,
    };

    try {
      if (editingId) {
        await apiFetch(`/v1/projects/${id}/circuits/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/v1/projects/${id}/circuits`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      resetForm();
      await refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao salvar circuito.");
    }
  }

  async function handleRemoveCircuit(circuitId: string) {
    await apiFetch(`/v1/projects/${id}/circuits/${circuitId}`, { method: "DELETE" });
    if (editingId === circuitId) resetForm();
    await refresh();
  }

  async function handleCalcularComodo() {
    const res = await apiFetch<SugestaoComodo>("/v1/projects/sugerir-comodo", {
      method: "POST",
      body: JSON.stringify({
        area_m2: Number(areaM2),
        perimetro_m: Number(perimetroM),
        ambiente,
      }),
    });
    setSugestao(res);
  }

  function aplicarSugestao(alvo: "iluminacao" | "tug") {
    if (!sugestao) return;
    setEditingId(null);
    setTipo(alvo);
    if (alvo === "iluminacao") {
      setNome("Iluminação");
      setPotencia(sugestao.iluminacao.potencia_w);
      setFp(sugestao.iluminacao.fator_potencia);
    } else {
      setNome(`Tomadas (${sugestao.tug.quantidade_pontos} pts)`);
      setPotencia(sugestao.tug.potencia_w);
      setFp(sugestao.tug.fator_potencia);
    }
    setPolos(1);
    setTensao(127);
    setExigeDr(ambiente !== "seco" || alvo === "tug");
  }

  async function handleSaveEntrada(e: FormEvent) {
    e.preventDefault();
    setSalvandoEntrada(true);
    try {
      const valor = Math.max(0, Number(distEntrada) || 0);
      await apiFetch(`/v1/projects/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          distancia_entrada_m: valor,
          cabo_entrada_mm2: caboEntradaManual ? Number(caboEntradaManual) : null,
        }),
      });
      await refresh();
    } finally {
      setSalvandoEntrada(false);
    }
  }

  function copyWhatsApp() {
    if (!data) return;
    const pg = data.protecao_geral;
    const alim = data.lista_materiais.alimentador;
    const peEnt = pg.cabo_entrada_pe_mm2 ?? pg.cabo_entrada_mm2;

    const fmtLinhaCores = (bitola: string, cores?: CaboCores, totalFallback?: number) => {
      const b = fmtBitola(bitola);
      if (!cores) return `- Cabo ${b}: ${fmtMetros(totalFallback ?? 0)}`;
      const partes: string[] = [];
      if (cores.fase_m > 0) partes.push(`Fase ${fmtMetros(cores.fase_m)}`);
      if (cores.neutro_m > 0) partes.push(`Neutro ${fmtMetros(cores.neutro_m)}`);
      if (cores.pe_m > 0) partes.push(`PE ${fmtMetros(cores.pe_m)}`);
      return `- Cabo ${b}: ${fmtMetros(cores.total_m)} (${partes.join(' | ')})`;
    };

    const circCores = data.lista_materiais.cabos_circuitos_cores;
    const cabos = circCores && Object.keys(circCores).length > 0
      ? Object.entries(circCores).map(([k, v]) => fmtLinhaCores(k, v)).join('\n')
      : Object.entries(data.lista_materiais.cabos_metros).map(([k, v]) => `- Cabo ${fmtBitola(k)}: ${fmtMetros(v)}`).join('\n');

    const disjs = Object.entries(data.lista_materiais.disjuntores)
      .map(([k, v]) => `- ${fmtProtecaoTexto(k)}: ${v} un`)
      .join('\n');
    const prots = Object.entries(data.lista_materiais.protecoes_qdc)
      .map(([k, v]) => `- ${fmtProtecaoTexto(k)}: ${v} un`)
      .join('\n');

    const blocoEntrada =
      alim && alim.distancia_m > 0
        ? [
            "",
            `*Cabo de Entrada / Alimentador (${fmtMetros(alim.distancia_m)}, +10% sobra — ${alim.composicao}):*`,
            ...Object.entries(alim.itens_metros).map(([k, v]) => `- ${fmtBitola(k)}: ${fmtMetros(v)}`),
          ]
        : [
            "",
            "*Cabo de Entrada (Padrão → QDC):*",
            `- Bitola recomendada: ${fmtNum(pg.cabo_entrada_mm2, 1, 0)} mm² (PE ${fmtNum(peEnt, 1, 0)} mm²) — informe a metragem no app`,
          ];

    const totalCores = data.lista_materiais.cabos_total_cores;
    const baseTotal = alim && alim.distancia_m > 0 && data.lista_materiais.cabos_total_metros
      ? data.lista_materiais.cabos_total_metros
      : data.lista_materiais.cabos_metros;
    const blocoTotal =
      totalCores && Object.keys(totalCores).length > 0
        ? [
            "",
            "*Total Consolidado de Cabos (+10% sobra):*",
            ...Object.entries(totalCores).map(([k, v]) => fmtLinhaCores(k, v)),
          ]
        : Object.keys(baseTotal).length > 0
          ? [
              "",
              "*Total Consolidado de Cabos (+10% sobra):*",
              ...Object.entries(baseTotal).map(([k, v]) => `- Cabo ${fmtBitola(k)}: ${fmtMetros(v)}`),
            ]
          : [];

    const texto = [
      `*Lista de Materiais - ${data.nome_obra}*`,
      `Sistema: ${data.sistema.toUpperCase()} (${data.tensao_nominal}V) | Demanda: ${fmtNum(pg.potencia_demandada_w / 1000, 2, 2)} kW`,
      "",
      "*Quadro e Proteções Gerais:*",
      `- ${data.lista_materiais.quadro}`,
      `- Cabo de entrada sugerido: ${fmtNum(pg.cabo_entrada_mm2, 1, 0)} mm² (PE ${fmtNum(peEnt, 1, 0)} mm²)`,
      prots,
      ...blocoEntrada,
      "",
      "*Disjuntores Terminais:*",
      disjs,
      "",
      "*Cabos dos Circuitos (+10% sobra, por cor):*",
      cabos,
      ...blocoTotal,
    ].join('\n');

    navigator.clipboard.writeText(texto);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  if (!data) return <div className="min-h-screen bg-slate-950 p-10 text-slate-400">Calculando projeto...</div>;

  const pg = data.protecao_geral;
  const maxPolos = data.sistema === "monofasico" ? 1 : data.sistema === "bifasico" ? 2 : 3;
  const minCaboEntrada = pg.cabo_entrada_minimo_mm2 ?? pg.cabo_entrada_mm2;
  const bitolasEntradaDisponiveis = [6, 10, 16, 25, 35, 50, 70, 95, 120].filter((b) => b >= minCaboEntrada);

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-8 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-blue-400"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Voltar aos projetos
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-white">{data.nome_obra}</h1>
              <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-200">
                {data.sistema === "monofasico"
                  ? "Monofásico"
                  : data.sistema === "bifasico"
                    ? "Bifásico"
                    : "Trifásico"}{" "}
                • {data.tensao_nominal}V
              </span>
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 tabular-nums">
              <span>
                Instalada:{" "}
                <strong className="font-mono font-semibold text-slate-200">
                  {fmtNum(pg.potencia_instalada_w / 1000, 2, 2)} kW
                </strong>
              </span>
              <span className="text-slate-700">•</span>
              <span>
                Demandada:{" "}
                <strong className="font-mono font-semibold text-slate-200">
                  {fmtNum(pg.potencia_demandada_w / 1000, 2, 2)} kW
                </strong>
              </span>
              <span className="text-slate-700">•</span>
              <span>FD {fmtNum(pg.fator_demanda_medio * 100, 0, 0)}%</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ProjectReportActions projectId={data.project_id} nomeObra={data.nome_obra} />
            <button
              type="button"
              onClick={() => setShowAssistente(!showAssistente)}
              className="inline-flex h-[38px] items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3.5 text-xs font-semibold text-blue-300 transition hover:border-blue-500/50 hover:bg-blue-500/20"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              </svg>
              {showAssistente ? "Ocultar assistente de cômodo" : "Calcular por cômodo (NBR 5410)"}
            </button>
          </div>
        </div>

        {/* Cards de Proteção Geral do QDC */}
        {(() => {
          const ocupPct =
            pg.quadro_din_recomendado > 0
              ? Math.min(100, Math.round((pg.modulos_ocupados / pg.quadro_din_recomendado) * 100))
              : 0;
          return (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Disjuntor Geral
                  </span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                    </svg>
                  </div>
                </div>
                <p className="mt-2 font-mono text-xl font-bold tracking-tight text-blue-300 tabular-nums">
                  {pg.disjuntor_geral_polos}P {pg.disjuntor_geral_a}A ({pg.disjuntor_geral_curva})
                </p>
                <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
                  Cabo {fmtNum(pg.cabo_entrada_mm2, 1, 0)} mm² (PE{" "}
                  {fmtNum(pg.cabo_entrada_pe_mm2 ?? pg.cabo_entrada_mm2, 1, 0)} mm²) • Id{" "}
                  {fmtNum(pg.corrente_demandada_a, 2, 2)}A
                  {pg.distancia_entrada_m && pg.distancia_entrada_m > 0
                    ? " • ΔV " + fmtPct(pg.queda_tensao_entrada_pct ?? 0)
                    : ""}
                </p>
                {pg.alerta_entrada && (
                  <p className="mt-1.5 text-[11px] text-amber-400/90">{pg.alerta_entrada}</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Proteção IDR (DR)
                  </span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      <polyline points="9 12 11 14 15 10" />
                    </svg>
                  </div>
                </div>
                <p className="mt-2 font-mono text-xl font-bold tracking-tight text-emerald-300 tabular-nums">
                  {pg.idr_necessario
                    ? pg.idr_polos + "P " + pg.idr_corrente_a + "A / " + pg.idr_sensibilidade_ma + "mA"
                    : "Não exigido"}
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  Alta sensibilidade contra choques
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    DPS Classe {pg.dps_classe}
                  </span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-400">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                  </div>
                </div>
                <p className="mt-2 font-mono text-xl font-bold tracking-tight text-amber-300 tabular-nums">
                  {pg.dps_modulos}× {pg.dps_uc_v}V / {pg.dps_in_ka}kA
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  Proteção contra surtos de tensão
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Quadro Recomendado
                  </span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/70 text-slate-300">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="3" />
                      <line x1="7" y1="9" x2="17" y2="9" />
                      <line x1="7" y1="15" x2="17" y2="15" />
                    </svg>
                  </div>
                </div>
                <p className="mt-2 font-mono text-xl font-bold tracking-tight text-white tabular-nums">
                  {pg.quadro_din_recomendado} módulos DIN
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={
                        "h-full rounded-full transition-all " +
                        (ocupPct > 85 ? "bg-amber-400" : "bg-blue-500")
                      }
                      style={{ width: ocupPct + "%" }}
                    />
                  </div>
                  <span className="font-mono text-[10.5px] font-semibold text-slate-300 tabular-nums">
                    {ocupPct}%
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  {pg.modulos_ocupados} ocupados • {pg.modulos_livres} livres
                </p>
              </div>
            </div>
          );
        })()}

        {/* Assistente Área/Perímetro */}
        {showAssistente && (
          <div className="rounded-2xl border border-blue-500/25 bg-slate-900/95 p-5 shadow-lg shadow-black/20">
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-800/80 pb-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                </svg>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Assistente NBR 5410 — Previsão por cômodo</h2>
                <p className="text-[11px] text-slate-400">Calcula iluminação e TUGs mínimas a partir de área e perímetro</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs text-slate-400">
                Área (m²)
                <input
                  type="number"
                  min={1}
                  step="0.1"
                  value={areaM2}
                  onChange={(e) => setAreaM2(Number(e.target.value))}
                  className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-sm tabular-nums text-slate-100 transition focus:border-blue-500 focus:outline-none"
                />
              </label>
              <label className="text-xs text-slate-400">
                Perímetro (m)
                <input
                  type="number"
                  min={1}
                  step="0.1"
                  value={perimetroM}
                  onChange={(e) => setPerimetroM(Number(e.target.value))}
                  className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-sm tabular-nums text-slate-100 transition focus:border-blue-500 focus:outline-none"
                />
              </label>
              <label className="text-xs text-slate-400">
                Tipo de ambiente
                <select
                  value={ambiente}
                  onChange={(e) => setAmbiente(e.target.value as "seco" | "umido" | "banheiro")}
                  className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
                >
                  <option value="seco">Área seca (sala, quarto)</option>
                  <option value="umido">Cozinha / copa / serviço</option>
                  <option value="banheiro">Banheiro</option>
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleCalcularComodo}
                  className="h-[38px] w-full rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Calcular mínimo
                </button>
              </div>
            </div>

            {sugestao && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 p-3">
                  <div>
                    <p className="font-semibold text-white">Iluminação: {sugestao.iluminacao.potencia_va} VA ({sugestao.iluminacao.potencia_w} W)</p>
                    <p className="text-slate-400">FP {sugestao.iluminacao.fator_potencia}</p>
                  </div>
                  <button type="button" onClick={() => aplicarSugestao("iluminacao")} className="rounded bg-blue-600 px-2.5 py-1 text-white hover:bg-blue-500">
                    Usar
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 p-3">
                  <div>
                    <p className="font-semibold text-white">TUGs: {sugestao.tug.potencia_va} VA ({sugestao.tug.potencia_w} W)</p>
                    <p className="text-slate-400">{sugestao.tug.detalhe}</p>
                  </div>
                  <button type="button" onClick={() => aplicarSugestao("tug")} className="rounded bg-blue-600 px-2.5 py-1 text-white hover:bg-blue-500">
                    Usar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Formulário Adicionar / Editar Circuito */}
        <form
          onSubmit={handleSaveCircuit}
          className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div
                className={
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border " +
                  (editingId
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                    : "border-blue-500/25 bg-blue-500/10 text-blue-400")
                }
              >
                {editingId ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                )}
              </div>
              <h2 className="text-sm font-semibold text-white">
                {editingId ? "Editando circuito" : "Adicionar circuito"}
              </h2>
            </div>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
              >
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-slate-400">
              Cômodo
              <input
                required
                placeholder="ex: Cozinha"
                value={comodo}
                onChange={(e) => setComodo(e.target.value)}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="text-xs text-slate-400">
              Descrição do circuito
              <input
                required
                placeholder="ex: Micro-ondas"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="text-xs text-slate-400">
              Tipo de circuito
              <select
                value={tipo}
                onChange={(e) => {
                  const novo = e.target.value as "iluminacao" | "tug" | "tue";
                  setTipo(novo);
                  setFp(novo === "tue" ? 1.0 : 0.92);
                }}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                <option value="iluminacao">Iluminação</option>
                <option value="tug">Tomadas (TUG)</option>
                <option value="tue">Uso Específico (TUE)</option>
              </select>
            </label>

            <label className="text-xs text-slate-400">
              Potência (W)
              <input
                type="number"
                required
                min={10}
                placeholder="ex: 1200"
                value={potencia}
                onChange={(e) => setPotencia(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-sm tabular-nums text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="text-xs text-slate-400">
              Tensão (V)
              <select
                value={tensao}
                onChange={(e) => setTensao(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                <option value={127}>127V</option>
                <option value={220}>220V</option>
                <option value={380}>380V</option>
              </select>
            </label>

            <label className="text-xs text-slate-400">
              Distância até o quadro (m)
              <input
                type="number"
                required
                min={1}
                step="0.5"
                placeholder="ex: 15"
                value={distancia}
                onChange={(e) => setDistancia(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-sm tabular-nums text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="text-xs text-slate-400">
              Número de polos
              <select
                value={polos}
                onChange={(e) => setPolos(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                <option value={1}>1 Polo (F+N)</option>
                {maxPolos >= 2 && <option value={2}>2 Polos (F+F)</option>}
                {maxPolos >= 3 && <option value={3}>3 Polos (3F+N)</option>}
              </select>
            </label>

            <label className="text-xs text-slate-400">
              Fator de potência (cos φ)
              <input
                type="number"
                required
                min={0.55}
                max={1.0}
                step="0.01"
                placeholder="ex: 0,92"
                value={fp}
                onChange={(e) => setFp(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-sm tabular-nums text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="text-xs text-slate-400">
              Temperatura ambiente (FCT)
              <select
                value={fct}
                onChange={(e) => setFct(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                {(tabelas?.fct_pvc ?? [{ temp_c: 30, fct: 1.0 }]).map((item) => (
                  <option key={item.temp_c} value={item.fct}>
                    {item.temp_c} °C (FCT {fmtNum(item.fct, 2, 2)})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs text-slate-400">
              Agrupamento no eletroduto (FCA)
              <select
                value={fca}
                onChange={(e) => setFca(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                {(tabelas?.fca_feixe ?? [{ label: "1 circuito", qtd: 1, fca: 1.0 }]).map((item) => (
                  <option key={item.qtd} value={item.fca}>
                    {item.label} (FCA {fmtNum(item.fca, 2, 2)})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col justify-end">
              <span className="mb-1 text-xs text-slate-400">Proteção contra choque</span>
              <label className="flex h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-xs font-medium text-slate-200 transition hover:border-slate-600">
                <input
                  type="checkbox"
                  checked={exigeDr}
                  onChange={(e) => setExigeDr(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                Proteção IDR (30 mA)
              </label>
            </div>

            <button
              type="submit"
              className="h-[38px] self-end rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              {editingId ? "Salvar alterações" : "Adicionar e calcular"}
            </button>
          </div>
          {erro && (
            <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {erro}
            </p>
          )}
        </form>

        {/* Equilíbrio de Fases */}
        <PhaseBalanceBar
          cargaPorFase={data.equilibrio.carga_por_fase_w}
          desequilibrioPct={data.equilibrio.desequilibrio_pct}
          status={data.equilibrio.status}
        />

        {/* Tabela de Circuitos */}
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/95 shadow-lg shadow-black/20">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Circuitos Dimensionados</h2>
                <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10.5px] font-medium text-slate-300">
                  NBR 5410
                </span>
              </div>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {data.equilibrio.circuitos.length}{" "}
              {data.equilibrio.circuitos.length === 1 ? "circuito" : "circuitos"} •{" "}
              {fmtNum(pg.potencia_instalada_w / 1000, 2, 2)} kW
            </span>
          </div>

          {data.equilibrio.circuitos.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800/80 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Circuito</th>
                    <th className="px-3 py-2.5 text-right font-medium">Potência</th>
                    <th className="px-3 py-2.5 text-right font-medium">Ib / Iz&apos;</th>
                    <th className="px-3 py-2.5 font-medium">Cabo (PE)</th>
                    <th className="px-3 py-2.5 font-medium">Disjuntor</th>
                    <th className="px-3 py-2.5 text-right font-medium">ΔV</th>
                    <th className="px-3 py-2.5 text-right font-medium">FCT / FCA</th>
                    <th className="px-3 py-2.5 font-medium">Fase</th>
                    <th className="px-4 py-2.5 text-right font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.equilibrio.circuitos.map((c, idx) => {
                    const fasePrincipal = c.fases_alocadas[0] ?? "R";
                    const faseClass =
                      fasePrincipal === "R"
                        ? "border-red-500/30 bg-red-500/10 text-red-300"
                        : fasePrincipal === "S"
                          ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                          : "border-indigo-500/30 bg-indigo-500/10 text-indigo-300";
                    return (
                      <tr key={c.id} className="transition hover:bg-slate-800/30">
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex min-w-[2.1rem] justify-center rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-300">
                              C{idx + 1}
                            </span>
                            <span className="font-medium text-slate-100">{c.nome}</span>
                            {c.exige_dr && (
                              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                DR
                              </span>
                            )}
                          </div>
                          {c.alerta && (
                            <p className="mt-1 pl-10 text-[11px] text-amber-400/90">{c.alerta}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-200">
                          {fmtNum(c.potencia_w, 0, 0)} W
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-300">
                          {fmtNum(c.corrente_projeto_a, 2, 2)}A / {fmtNum(c.iz_corrigido_a, 1, 0)}A
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums">
                          <span className="font-semibold text-blue-300">
                            {fmtNum(c.cabo_mm2, 1, 0)} mm²
                          </span>{" "}
                          <span className="text-emerald-400/90">
                            (PE {fmtNum(c.cabo_pe_mm2, 1, 0)})
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-slate-200">
                          {c.polos}P {c.disjuntor_a}A ({c.curva})
                        </td>
                        <td
                          className={
                            "whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums " +
                            (c.queda_tensao_pct > 4 ? "font-semibold text-amber-300" : "text-slate-300")
                          }
                        >
                          {fmtPct(c.queda_tensao_pct)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-400">
                          {fmtNum(c.fct, 2, 2)} / {fmtNum(c.fca, 2, 2)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={
                              "inline-flex rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold " +
                              faseClass
                            }
                          >
                            {c.fases_alocadas.join("+")}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(c)}
                              className="rounded-md px-2 py-1 text-xs font-medium text-blue-400 transition hover:bg-blue-500/10 hover:text-blue-300"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveCircuit(c.id)}
                              className="rounded-md px-2 py-1 text-xs font-medium text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
                            >
                              Remover
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-5 py-6 text-center text-xs text-slate-500">
              Nenhum circuito cadastrado ainda. Use o formulário acima ou o assistente por cômodo.
            </div>
          )}
        </div>

        {/* Lista de Materiais */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20">
          {/* Cabeçalho */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-white">Lista de Materiais</h3>
                <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                  QDC {pg.quadro_din_recomendado} módulos DIN
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">{pg.nota_concessionaria}</p>
            </div>

            <button
              type="button"
              onClick={copyWhatsApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              {copiado ? "Copiado!" : "Copiar p/ WhatsApp"}
            </button>
          </div>

          {/* Alimentador compacto */}
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-slate-400">
                Cabo de Entrada (Padrão → QDC)
              </span>
              {data.lista_materiais.alimentador && (
                <span className="font-mono text-slate-300">
                  {data.lista_materiais.alimentador.composicao} • {fmtNum(data.lista_materiais.alimentador.cabo_mm2, 1, 0)} mm²
                  {data.lista_materiais.alimentador.distancia_m > 0
                    ? " • ΔV " + fmtPct(pg.queda_tensao_entrada_pct ?? 0)
                    : ""}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveEntrada} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <label className="text-xs text-slate-400">
                Bitola do cabo de entrada
                <select
                  value={caboEntradaManual}
                  onChange={(e) => setCaboEntradaManual(e.target.value)}
                  className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Automático NBR 5410 ({fmtNum(minCaboEntrada, 1, 0)} mm²)</option>
                  {bitolasEntradaDisponiveis.map((b) => (
                    <option key={b} value={String(b)}>
                      {fmtNum(b, 1, 0)} mm²{b === minCaboEntrada ? " (mínimo)" : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs text-slate-400">
                Distância padrão → QDC (m)
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  value={distEntrada}
                  onChange={(e) => setDistEntrada(e.target.value)}
                  className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={salvandoEntrada}
                className="h-[38px] rounded-lg bg-blue-600 px-5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                {salvandoEntrada ? "Salvando..." : "Salvar entrada"}
              </button>
            </form>

            {data.lista_materiais.alimentador && data.lista_materiais.alimentador.distancia_m > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-slate-800/80 pt-3 text-xs">
                {Object.entries(data.lista_materiais.alimentador.itens_metros).map(([k, v]) => {
                  const lower = k.toLowerCase();
                  const isNeutro = lower.includes("neutro");
                  const isTerra = lower.includes("terra") || lower.includes("pe");
                  const dot = isNeutro
                    ? "bg-sky-400"
                    : isTerra
                      ? "border border-yellow-300 bg-emerald-500"
                      : "bg-amber-400";
                  return (
                    <span key={k} className="inline-flex items-center gap-2 text-slate-300">
                      <span className={"h-2 w-2 rounded-full " + dot} />
                      <span>{fmtBitola(k)}</span>
                      <span className="font-mono font-semibold tabular-nums text-white">{fmtMetros(v)}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabela única de Cabos (+10% sobra) */}
          {(() => {
            const alim = data.lista_materiais.alimentador;
            const hasAlim = Boolean(alim && alim.distancia_m > 0);
            const mostrarTotal = modoCabos === "total" && hasAlim;
            const mapaTotais =
              mostrarTotal && data.lista_materiais.cabos_total_metros
                ? data.lista_materiais.cabos_total_metros
                : data.lista_materiais.cabos_metros;
            const mapaCores = mostrarTotal
              ? data.lista_materiais.cabos_total_cores
              : data.lista_materiais.cabos_circuitos_cores;
            const entries = Object.entries(mapaTotais);
            const somaGeral = entries.reduce((acc, [, v]) => acc + v, 0);

            return (
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/40">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Cabos (+10% sobra)
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {entries.length} bitolas • {fmtMetros(somaGeral)}
                    </span>
                  </div>

                  {hasAlim && (
                    <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setModoCabos("total")}
                        className={
                          "rounded-md px-2.5 py-1 font-medium transition " +
                          (modoCabos === "total"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-400 hover:text-white")
                        }
                      >
                        Total (compra)
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoCabos("circuitos")}
                        className={
                          "rounded-md px-2.5 py-1 font-medium transition " +
                          (modoCabos === "circuitos"
                            ? "bg-blue-600 text-white"
                            : "text-slate-400 hover:text-white")
                        }
                      >
                        Só circuitos
                      </button>
                    </div>
                  )}
                </div>

                {entries.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-800/80 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Bitola</th>
                          <th className="px-4 py-2.5 text-right font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                              Fase
                            </span>
                          </th>
                          <th className="px-4 py-2.5 text-right font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                              Neutro
                            </span>
                          </th>
                          <th className="px-4 py-2.5 text-right font-medium">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full border border-yellow-300 bg-emerald-500" />
                              Terra (PE)
                            </span>
                          </th>
                          <th className="px-4 py-2.5 text-right font-medium">Total</th>
                          <th className="px-4 py-2.5 text-right font-medium">Rolos (100 m)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {entries.map(([k, v]) => {
                          const c = mapaCores?.[k];
                          const rList: string[] = [];
                          if (c) {
                            if (c.fase_m >= 80) rList.push(Math.ceil(c.fase_m / 100) + "F");
                            if (c.neutro_m >= 80) rList.push(Math.ceil(c.neutro_m / 100) + "N");
                            if (c.pe_m >= 80) rList.push(Math.ceil(c.pe_m / 100) + "PE");
                          }
                          return (
                            <tr key={k} className="transition hover:bg-slate-800/30">
                              <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-100">
                                {fmtBitola(k)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                                {c && c.fase_m > 0 ? fmtMetros(c.fase_m) : <span className="text-slate-600">—</span>}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                                {c && c.neutro_m > 0 ? fmtMetros(c.neutro_m) : <span className="text-slate-600">—</span>}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                                {c && c.pe_m > 0 ? fmtMetros(c.pe_m) : <span className="text-slate-600">—</span>}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-300">
                                {fmtMetros(c ? c.total_m : v)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-xs text-slate-400">
                                {rList.length > 0 ? rList.join(" · ") : "Por metro"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="px-4 py-4 text-xs text-slate-500">
                    Cadastre circuitos ou informe a metragem do alimentador para gerar a lista de cabos.
                  </p>
                )}

                {entries.length > 0 && (
                  <p className="border-t border-slate-800/60 px-4 py-2 text-[11px] text-slate-500">
                    Sugestão de rolos de 100 m por cor a partir de 80 m (ex.: 4F = 4 rolos fase).
                  </p>
                )}
              </div>
            );
          })()}

          {/* Proteções e Disjuntores lado a lado (compactos e alinhados) */}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-slate-300">
                  Proteções Gerais (QDC)
                </span>
                <span className="font-mono text-slate-500">
                  {Object.keys(data.lista_materiais.protecoes_qdc).length} itens
                </span>
              </div>
              <ul className="divide-y divide-slate-800/60 text-xs">
                {Object.entries(data.lista_materiais.protecoes_qdc).map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3 py-2">
                    <span className="text-slate-200">{fmtProtecaoTexto(k)}</span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-300">{v}×</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-slate-300">
                  Disjuntores Terminais
                </span>
                <span className="font-mono text-slate-500">
                  {Object.keys(data.lista_materiais.disjuntores).length} tipos
                </span>
              </div>
              {Object.entries(data.lista_materiais.disjuntores).length > 0 ? (
                <ul className="divide-y divide-slate-800/60 text-xs">
                  {Object.entries(data.lista_materiais.disjuntores).map(([k, v]) => (
                    <li key={k} className="flex items-center justify-between gap-3 py-2">
                      <span className="text-slate-200">{fmtProtecaoTexto(k)}</span>
                      <span className="font-mono font-semibold tabular-nums text-blue-300">{v}×</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-xs text-slate-500">Sem disjuntores terminais calculados.</p>
              )}
            </div>
          </div>
        </div>

        {/* Diagrama QDC Dinâmico */}
        <QdcDiagramSvg circuitos={data.equilibrio.circuitos} protecaoGeral={pg} nomeObra={data.nome_obra} sistema={data.sistema} />
      </div>
    </main>
  );
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 p-10 text-slate-400">Calculando projeto...</div>}>
      <ProjectPageContent />
    </Suspense>
  );
}
