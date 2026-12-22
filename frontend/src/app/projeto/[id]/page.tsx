"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Cable, Calculator, Copy, Gauge, LayoutGrid, Pencil, Plus, Power, Save, ShieldCheck, Trash2, Zap, type LucideIcon } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { DrBadge, FasesBadge, TipoBadge } from "@/components/badges";
import { apiFetch } from "@/lib/api";
import { SISTEMA_LABEL, fmtNum, fmtPct } from "@/lib/format";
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

function fmtMetros(val: number): string {
  return fmtNum(val, 1) + " m";
}

function fmtBitola(label: string): string {
  return label.replace(/(\d)\.(\d)/g, "$1,$2");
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

  const [showPrevisao, setShowPrevisao] = useState(false);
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
      setErro(err instanceof Error ? err.message : "Não foi possível salvar o circuito.");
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
      return `- Cabo ${b}: ${fmtMetros(cores.total_m)} (${partes.join(', ')})`;
    };

    const circCores = data.lista_materiais.cabos_circuitos_cores;
    const cabos = circCores && Object.keys(circCores).length > 0
      ? Object.entries(circCores).map(([k, v]) => fmtLinhaCores(k, v)).join('\n')
      : Object.entries(data.lista_materiais.cabos_metros).map(([k, v]) => `- Cabo ${fmtBitola(k)}: ${fmtMetros(v)}`).join('\n');

    const disjs = Object.entries(data.lista_materiais.disjuntores)
      .map(([k, v]) => `- ${k}: ${v} un`)
      .join('\n');
    const prots = Object.entries(data.lista_materiais.protecoes_qdc)
      .map(([k, v]) => `- ${k}: ${v} un`)
      .join('\n');

    const blocoEntrada =
      alim && alim.distancia_m > 0
        ? [
            "",
            `*Alimentador (${fmtMetros(alim.distancia_m)}, ${alim.composicao}):*`,
            ...Object.entries(alim.itens_metros).map(([k, v]) => `- ${fmtBitola(k)}: ${fmtMetros(v)}`),
          ]
        : [
            "",
            "*Alimentador:*",
            `- Seção ${fmtNum(pg.cabo_entrada_mm2, 1)} mm² (PE ${fmtNum(peEnt, 1)} mm²), comprimento a definir`,
          ];

    const totalCores = data.lista_materiais.cabos_total_cores;
    const baseTotal = alim && alim.distancia_m > 0 && data.lista_materiais.cabos_total_metros
      ? data.lista_materiais.cabos_total_metros
      : data.lista_materiais.cabos_metros;
    const blocoTotal =
      totalCores && Object.keys(totalCores).length > 0
        ? [
            "",
            "*Total de cabos:*",
            ...Object.entries(totalCores).map(([k, v]) => fmtLinhaCores(k, v)),
          ]
        : Object.keys(baseTotal).length > 0
          ? [
              "",
              "*Total de cabos:*",
              ...Object.entries(baseTotal).map(([k, v]) => `- Cabo ${fmtBitola(k)}: ${fmtMetros(v)}`),
            ]
          : [];

    const texto = [
      `*Lista de materiais - ${data.nome_obra}*`,
      `${SISTEMA_LABEL[data.sistema] ?? data.sistema}, ${data.tensao_nominal} V. Demanda: ${fmtNum(pg.potencia_demandada_w / 1000, 2, 2)} kW`,
      "",
      "*Quadro e proteção geral:*",
      `- ${data.lista_materiais.quadro}`,
      `- Alimentador: ${fmtNum(pg.cabo_entrada_mm2, 1)} mm² (PE ${fmtNum(peEnt, 1)} mm²)`,
      prots,
      ...blocoEntrada,
      "",
      "*Disjuntores dos circuitos:*",
      disjs,
      "",
      "*Cabos dos circuitos:*",
      cabos,
      ...blocoTotal,
      "",
      "Metragens com 10% de sobra.",
    ].join('\n');

    navigator.clipboard.writeText(texto);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  if (!data) return <Carregando />;

  const pg = data.protecao_geral;
  const maxPolos = data.sistema === "monofasico" ? 1 : data.sistema === "bifasico" ? 2 : 3;
  const minCaboEntrada = pg.cabo_entrada_minimo_mm2 ?? pg.cabo_entrada_mm2;
  const bitolasEntradaDisponiveis = [6, 10, 16, 25, 35, 50, 70, 95, 120].filter((b) => b >= minCaboEntrada);

  const circuitos = data.equilibrio.circuitos;
  const lm = data.lista_materiais;
  const temAlimentador = Boolean(lm.alimentador && lm.alimentador.distancia_m > 0);
  const cabosTotais = modoCabos === "total" && temAlimentador;
  const cabosMetros = Object.entries((cabosTotais && lm.cabos_total_metros) || lm.cabos_metros);
  const cabosCores = cabosTotais ? lm.cabos_total_cores : lm.cabos_circuitos_cores;

  const resumo: { icone: LucideIcon; label: string; valor: string; detalhe: string }[] = [
    {
      icone: Gauge,
      label: "Demanda",
      valor: `${fmtNum(pg.potencia_demandada_w / 1000, 2, 2)} kW`,
      detalhe: `Instalada ${fmtNum(pg.potencia_instalada_w / 1000, 2, 2)} kW, FD ${fmtNum(pg.fator_demanda_medio, 2, 2)}`,
    },
    {
      icone: Power,
      label: "Disjuntor geral",
      valor: `${pg.disjuntor_geral_polos}P ${pg.disjuntor_geral_a} A`,
      detalhe: `Curva ${pg.disjuntor_geral_curva}, corrente de demanda ${fmtNum(pg.corrente_demandada_a, 1, 1)} A`,
    },
    {
      icone: Cable,
      label: "Alimentador",
      valor: `${fmtNum(pg.cabo_entrada_mm2, 1)} mm²`,
      detalhe:
        `PE ${fmtNum(pg.cabo_entrada_pe_mm2 ?? pg.cabo_entrada_mm2, 1)} mm²` +
        (temAlimentador ? `, queda ${fmtPct(pg.queda_tensao_entrada_pct ?? 0)}` : ""),
    },
    {
      icone: ShieldCheck,
      label: "IDR",
      valor: pg.idr_necessario ? `${pg.idr_polos}P ${pg.idr_corrente_a} A` : "Não previsto",
      detalhe: pg.idr_necessario ? `Sensibilidade ${pg.idr_sensibilidade_ma} mA` : "Nenhum circuito com DR",
    },
    {
      icone: Zap,
      label: "DPS",
      valor: `${pg.dps_modulos} x ${pg.dps_uc_v} V`,
      detalhe: `Classe ${pg.dps_classe}, ${pg.dps_in_ka} kA`,
    },
    {
      icone: LayoutGrid,
      label: "Quadro",
      valor: `${pg.quadro_din_recomendado} módulos`,
      detalhe: `${pg.modulos_ocupados} ocupados, ${pg.modulos_livres} livres`,
    },
  ];

  return (
    <main className="min-h-screen">
      <AppHeader active="obras" />

      <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{data.nome_obra}</h1>
            <p className="mt-0.5 text-[13px] text-ink-3">
              {SISTEMA_LABEL[data.sistema] ?? data.sistema}, {data.tensao_nominal} V
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ProjectReportActions projectId={data.project_id} nomeObra={data.nome_obra} />
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {resumo.map(({ icone: Icone, label, valor, detalhe }) => (
            <div key={label} className="panel p-4 tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[13px] font-medium text-ink-2">{label}</dt>
                <span className="icon-box" aria-hidden="true">
                  <Icone size={16} strokeWidth={1.75} />
                </span>
              </div>
              <dd className="mt-1.5 text-xl font-semibold tracking-tight">{valor}</dd>
              <dd className="mt-1 text-xs text-ink-3">{detalhe}</dd>
            </div>
          ))}
        </dl>
        {pg.alerta_entrada && <p className="notice notice-warn">{pg.alerta_entrada}</p>}

        <form onSubmit={handleSaveCircuit} className="panel">
          <div className="panel-head">
            <h2 className="panel-title">{editingId ? "Editar circuito" : "Novo circuito"}</h2>
            <button type="button" aria-expanded={showPrevisao} onClick={() => setShowPrevisao(!showPrevisao)} className="link text-xs">
              {showPrevisao ? "Fechar previsão de cargas" : "Previsão de cargas por cômodo"}
            </button>
          </div>

          {showPrevisao && (
            <div className="border-b border-line bg-canvas p-4">
              <p className="mb-3 text-xs text-ink-2">Carga mínima de iluminação e TUGs conforme NBR 5410, 9.5.2.</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="field">
                  Área (m²)
                  <input type="number" min={1} step="0.1" value={areaM2} onChange={(e) => setAreaM2(Number(e.target.value))} className="control" />
                </label>
                <label className="field">
                  Perímetro (m)
                  <input type="number" min={1} step="0.1" value={perimetroM} onChange={(e) => setPerimetroM(Number(e.target.value))} className="control" />
                </label>
                <label className="field">
                  Ambiente
                  <select value={ambiente} onChange={(e) => setAmbiente(e.target.value as "seco" | "umido" | "banheiro")} className="control">
                    <option value="seco">Sala, quarto e demais áreas secas</option>
                    <option value="umido">Cozinha, copa, área de serviço</option>
                    <option value="banheiro">Banheiro</option>
                  </select>
                </label>
                <button type="button" onClick={handleCalcularComodo} className="btn self-end">
                  <Calculator size={16} aria-hidden="true" />
                  Calcular carga mínima
                </button>
              </div>

              {sugestao && (
                <div className="panel mt-3 overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Carga</th>
                        <th className="num">S (VA)</th>
                        <th className="num">P (W)</th>
                        <th className="num">FP</th>
                        <th>Composição</th>
                        <th className="num">
                          <span className="sr-only">Ações</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Iluminação</td>
                        <td className="num">{fmtNum(sugestao.iluminacao.potencia_va)}</td>
                        <td className="num">{fmtNum(sugestao.iluminacao.potencia_w)}</td>
                        <td className="num">{fmtNum(sugestao.iluminacao.fator_potencia, 2, 2)}</td>
                        <td />
                        <td className="num">
                          <button type="button" onClick={() => aplicarSugestao("iluminacao")} className="btn btn-sm">
                            Preencher circuito
                          </button>
                        </td>
                      </tr>
                      <tr>
                        <td>TUG</td>
                        <td className="num">{fmtNum(sugestao.tug.potencia_va)}</td>
                        <td className="num">{fmtNum(sugestao.tug.potencia_w)}</td>
                        <td className="num">{fmtNum(sugestao.tug.fator_potencia, 2, 2)}</td>
                        <td>{sugestao.tug.detalhe}</td>
                        <td className="num">
                          <button type="button" onClick={() => aplicarSugestao("tug")} className="btn btn-sm">
                            Preencher circuito
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            <label className="field">
              Cômodo
              <input required maxLength={80} placeholder="Ex.: Cozinha" value={comodo} onChange={(e) => setComodo(e.target.value)} className="control" />
            </label>
            <label className="field xl:col-span-2">
              Descrição
              <input required maxLength={120} placeholder="Ex.: Micro-ondas" value={nome} onChange={(e) => setNome(e.target.value)} className="control" />
            </label>
            <label className="field">
              Tipo
              <select
                value={tipo}
                onChange={(e) => {
                  const novo = e.target.value as "iluminacao" | "tug" | "tue";
                  setTipo(novo);
                  setFp(novo === "tue" ? 1.0 : 0.92);
                }}
                className="control"
              >
                <option value="iluminacao">Iluminação</option>
                <option value="tug">TUG (uso geral)</option>
                <option value="tue">TUE (uso específico)</option>
              </select>
            </label>
            <label className="field">
              Potência (W)
              <input type="number" required min={10} value={potencia} onChange={(e) => setPotencia(Number(e.target.value))} className="control" />
            </label>
            <label className="field">
              Fator de potência
              <input type="number" required min={0.55} max={1.0} step="0.01" value={fp} onChange={(e) => setFp(Number(e.target.value))} className="control" />
            </label>
            <label className="field">
              Tensão
              <select value={tensao} onChange={(e) => setTensao(Number(e.target.value))} className="control">
                <option value={127}>127 V</option>
                <option value={220}>220 V</option>
                <option value={380}>380 V</option>
              </select>
            </label>
            <label className="field">
              Polos
              <select value={polos} onChange={(e) => setPolos(Number(e.target.value))} className="control">
                <option value={1}>1P (F+N)</option>
                {maxPolos >= 2 && <option value={2}>2P (2F)</option>}
                {maxPolos >= 3 && <option value={3}>3P (3F+N)</option>}
              </select>
            </label>
            <label className="field">
              Distância ao quadro (m)
              <input type="number" required min={1} step="0.5" value={distancia} onChange={(e) => setDistancia(Number(e.target.value))} className="control" />
            </label>
            <label className="field">
              Temperatura (FCT)
              <select value={fct} onChange={(e) => setFct(Number(e.target.value))} className="control">
                {(tabelas?.fct_pvc ?? [{ temp_c: 30, fct: 1.0 }]).map((item) => (
                  <option key={item.temp_c} value={item.fct}>
                    {item.temp_c} °C ({fmtNum(item.fct, 2, 2)})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Agrupamento (FCA)
              <select value={fca} onChange={(e) => setFca(Number(e.target.value))} className="control">
                {(tabelas?.fca_feixe ?? [{ label: "1 circuito", qtd: 1, fca: 1.0 }]).map((item) => (
                  <option key={item.qtd} value={item.fca}>
                    {item.label} ({fmtNum(item.fca, 2, 2)})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex h-[34px] cursor-pointer items-center gap-2 self-end text-[13px]">
              <input type="checkbox" checked={exigeDr} onChange={(e) => setExigeDr(e.target.checked)} className="h-4 w-4 accent-accent" />
              Protegido por DR 30 mA
            </label>
          </div>

          {erro && (
            <p role="alert" className="notice notice-error mx-4 mb-4">
              {erro}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
            {editingId && (
              <button type="button" onClick={resetForm} className="btn">
                Cancelar
              </button>
            )}
            <button type="submit" className="btn btn-primary">
              {editingId ? <Save size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              {editingId ? "Salvar circuito" : "Adicionar circuito"}
            </button>
          </div>
        </form>

        <section className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Quadro de cargas</h2>
            <p className="text-xs text-ink-3">Cobre PVC 70 °C, método B1. Queda máxima de 4%.</p>
          </div>
          {circuitos.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Circ.</th>
                    <th className="w-full">Descrição</th>
                    <th>Tipo</th>
                    <th className="num">P (W)</th>
                    <th className="num">U (V)</th>
                    <th className="num">Ib (A)</th>
                    <th className="num">Disjuntor</th>
                    <th className="num">Iz (A)</th>
                    <th className="num">Fase (mm²)</th>
                    <th className="num">PE (mm²)</th>
                    <th className="num">Queda (%)</th>
                    <th className="num">FCT</th>
                    <th className="num">FCA</th>
                    <th>Fases</th>
                    <th>DR</th>
                    <th className="num">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {circuitos.map((c, idx) => (
                    <tr key={c.id} className={c.id === editingId ? "[&>td]:bg-accent-soft" : undefined}>
                      <td className="font-medium">C{idx + 1}</td>
                      <td className="min-w-48">
                        {c.nome}
                        {c.alerta && <span className="mt-0.5 block text-xs text-warn">{c.alerta}</span>}
                      </td>
                      <td>
                        <TipoBadge tipo={c.tipo} />
                      </td>
                      <td className="num">{fmtNum(c.potencia_w)}</td>
                      <td className="num">{c.tensao_v}</td>
                      <td className="num">{fmtNum(c.corrente_projeto_a, 2, 2)}</td>
                      <td className="num">
                        {c.polos}P {c.disjuntor_a} {c.curva}
                      </td>
                      <td className="num">{fmtNum(c.iz_corrigido_a, 1, 1)}</td>
                      <td className="num font-medium">{fmtNum(c.cabo_mm2, 1, 1)}</td>
                      <td className="num">{fmtNum(c.cabo_pe_mm2, 1, 1)}</td>
                      <td className={"num" + (c.queda_tensao_pct > 4 ? " font-semibold text-warn" : "")}>
                        {fmtNum(c.queda_tensao_pct, 2, 2)}
                      </td>
                      <td className="num">{fmtNum(c.fct, 2, 2)}</td>
                      <td className="num">{fmtNum(c.fca, 2, 2)}</td>
                      <td>
                        <FasesBadge fases={c.fases_alocadas} />
                      </td>
                      <td>
                        <DrBadge ativo={c.exige_dr} />
                      </td>
                      <td className="num text-xs">
                        <span className="inline-flex gap-1">
                          <button type="button" onClick={() => startEdit(c)} className="icon-btn" aria-label={`Editar circuito C${idx + 1}`} title="Editar">
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCircuit(c.id)}
                            className="icon-btn icon-btn-danger"
                            aria-label={`Excluir circuito C${idx + 1}`}
                            title="Excluir"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td />
                    <td colSpan={2}>Total instalado</td>
                    <td className="num">{fmtNum(pg.potencia_instalada_w)}</td>
                    <td colSpan={12} />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <p className="p-4 text-[13px] text-ink-3">Nenhum circuito cadastrado.</p>
          )}
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <PhaseBalanceBar
            cargaPorFase={data.equilibrio.carga_por_fase_w}
            desequilibrioPct={data.equilibrio.desequilibrio_pct}
            status={data.equilibrio.status}
          />

          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Alimentador (padrão de entrada até o QDC)</h2>
              {lm.alimentador && <p className="text-xs text-ink-3">{lm.alimentador.composicao}</p>}
            </div>
            <form onSubmit={handleSaveEntrada} className="grid items-end gap-3 p-4 sm:grid-cols-[1fr_1fr_auto]">
              <label className="field">
                Seção do cabo
                <select value={caboEntradaManual} onChange={(e) => setCaboEntradaManual(e.target.value)} className="control">
                  <option value="">Calculada: {fmtNum(minCaboEntrada, 1)} mm²</option>
                  {bitolasEntradaDisponiveis.map((b) => (
                    <option key={b} value={String(b)}>
                      {fmtNum(b, 1)} mm²{b === minCaboEntrada ? " (mínima)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Comprimento (m)
                <input type="number" min={0} max={500} step="0.5" value={distEntrada} onChange={(e) => setDistEntrada(e.target.value)} className="control" />
              </label>
              <button type="submit" disabled={salvandoEntrada} className="btn">
                <Save size={16} aria-hidden="true" />
                {salvandoEntrada ? "Salvando..." : "Salvar alimentador"}
              </button>
            </form>
            {lm.alimentador && temAlimentador && (
              <p className="border-t border-line px-4 py-2.5 text-xs tabular-nums text-ink-2">
                {Object.entries(lm.alimentador.itens_metros)
                  .map(([k, v]) => `${fmtBitola(k)}: ${fmtMetros(v)}`)
                  .join("; ")}
              </p>
            )}
          </section>
        </div>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Lista de materiais</h2>
              <p className="mt-0.5 text-xs text-ink-3">Metragens de cabo com 10% de sobra. {pg.nota_concessionaria}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {temAlimentador && (
                <div className="segmented">
                  <button type="button" aria-pressed={modoCabos === "total"} onClick={() => setModoCabos("total")}>
                    Com alimentador
                  </button>
                  <button type="button" aria-pressed={modoCabos === "circuitos"} onClick={() => setModoCabos("circuitos")}>
                    Só circuitos
                  </button>
                </div>
              )}
              <button type="button" onClick={copyWhatsApp} className="btn btn-sm">
                <Copy size={14} aria-hidden="true" />
                {copiado ? "Lista copiada" : "Copiar para WhatsApp"}
              </button>
            </div>
          </div>

          {cabosMetros.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Cabo</th>
                    <th className="num">Fase (m)</th>
                    <th className="num">Neutro, azul-claro (m)</th>
                    <th className="num">PE, verde-amarelo (m)</th>
                    <th className="num">Total (m)</th>
                    <th className="num" title="Rolos por cor, para metragens a partir de 80 m">
                      Rolos de 100 m
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cabosMetros.map(([k, v]) => {
                    const c = cabosCores?.[k];
                    const rolos = c
                      ? ([["F", c.fase_m], ["N", c.neutro_m], ["PE", c.pe_m]] as const)
                          .filter(([, m]) => m >= 80)
                          .map(([cor, m]) => `${Math.ceil(m / 100)} ${cor}`)
                      : [];
                    return (
                      <tr key={k}>
                        <td className="whitespace-nowrap">{fmtBitola(k)}</td>
                        <td className="num">{c && c.fase_m > 0 ? fmtNum(c.fase_m, 1, 1) : "-"}</td>
                        <td className="num">{c && c.neutro_m > 0 ? fmtNum(c.neutro_m, 1, 1) : "-"}</td>
                        <td className="num">{c && c.pe_m > 0 ? fmtNum(c.pe_m, 1, 1) : "-"}</td>
                        <td className="num font-semibold">{fmtNum(c ? c.total_m : v, 1, 1)}</td>
                        <td className="num">{rolos.length > 0 ? rolos.join(", ") : "Por metro"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-4 text-[13px] text-ink-3">Sem cabos calculados. Cadastre circuitos ou informe o comprimento do alimentador.</p>
          )}

          <div className="grid border-t border-line md:grid-cols-2 md:divide-x md:divide-line">
            <TabelaItens titulo="Quadro e proteção geral" itens={{ [lm.quadro]: 1, ...lm.protecoes_qdc }} />
            <TabelaItens titulo="Disjuntores dos circuitos" itens={lm.disjuntores} />
          </div>
        </section>

        <QdcDiagramSvg circuitos={circuitos} protecaoGeral={pg} nomeObra={data.nome_obra} sistema={data.sistema} />
      </div>
    </main>
  );
}

function TabelaItens({ titulo, itens }: { titulo: string; itens: Record<string, number> }) {
  const entries = Object.entries(itens);
  return (
    <table className="data-table self-start">
      <thead>
        <tr>
          <th>{titulo}</th>
          <th className="num">Qtd.</th>
        </tr>
      </thead>
      <tbody>
        {entries.map(([nome, qtd]) => (
          <tr key={nome}>
            <td>{nome}</td>
            <td className="num">{qtd}</td>
          </tr>
        ))}
        {entries.length === 0 && (
          <tr>
            <td colSpan={2} className="text-ink-3">
              Nenhum item.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function Carregando() {
  return <p className="p-10 text-center text-sm text-ink-3">Carregando obra...</p>;
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <ProjectPageContent />
    </Suspense>
  );
}
