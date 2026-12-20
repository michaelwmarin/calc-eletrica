"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

interface User {
  id: string;
  nome: string;
  email: string;
}

interface Project {
  id: string;
  nome_obra: string;
  tipo_local: string;
  sistema: string;
  tensao_nominal: number;
  circuits: { id: string }[];
}

interface ProjectTemplate {
  key: string;
  titulo: string;
  descricao: string;
  nome_obra_padrao: string;
  tipo_local: string;
  sistema: string;
  tensao_nominal: number;
  distancia_entrada_m: number;
  circuit_count: number;
  total_power_w: number;
  highlights: string[];
}

function fmtNum(val: number, maxFrac = 0): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  }).format(val);
}

const SISTEMA_LABEL: Record<string, string> = {
  monofasico: "Monofásico",
  bifasico: "Bifásico",
  trifasico: "Trifásico",
};

const SISTEMA_BADGE: Record<string, string> = {
  monofasico: "border-blue-500/25 bg-blue-500/10 text-blue-300",
  bifasico: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  trifasico: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
};

const LOCAL_LABEL: Record<string, string> = {
  residencial: "Residencial",
  comercial: "Comercial",
  industrial: "Industrial",
};

function getCircuitCount(project: Project): number {
  return project.circuits?.length ?? 0;
}

function TemplateIcon({ templateKey }: { templateKey: string }) {
  if (templateKey === "loja-comercial") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9l1.5-5h15L21 9" />
        <path d="M4 9v11h16V9" />
        <path d="M9 20v-6h6v6" />
      </svg>
    );
  }
  if (templateKey === "apto-2q") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <line x1="9" y1="8" x2="10" y2="8" />
        <line x1="14" y1="8" x2="15" y2="8" />
        <line x1="9" y1="12" x2="10" y2="12" />
        <line x1="14" y1="12" x2="15" y2="12" />
        <path d="M10 21v-4h4v4" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </svg>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [templates, setTemplates] = useState<ProjectTemplate[]>([]);
  const [selectedTpl, setSelectedTpl] = useState<ProjectTemplate | null>(null);
  const [tplNomeObra, setTplNomeObra] = useState("");
  const [creatingTpl, setCreatingTpl] = useState(false);
  const [erroTpl, setErroTpl] = useState("");

  const [nomeObra, setNomeObra] = useState("");
  const [tipoLocal, setTipoLocal] = useState("residencial");
  const [sistema, setSistema] = useState("trifasico");
  const [tensao, setTensao] = useState(220);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [erroLista, setErroLista] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [me, list, tpls] = await Promise.all([
          apiFetch<User>("/v1/auth/me"),
          apiFetch<Project[]>("/v1/projects"),
          apiFetch<ProjectTemplate[]>("/v1/projects/templates").catch(() => [] as ProjectTemplate[]),
        ]);
        if (!active) return;
        setUser(me);
        setProjects(list);
        setTemplates(tpls);
      } catch {
        if (active) router.push("/login");
      }
    }

    loadData();
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!selectedTpl) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !creatingTpl) {
        setSelectedTpl(null);
        setErroTpl("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTpl, creatingTpl]);

  const stats = useMemo(() => {
    const totalCircuitos = projects.reduce((acc, p) => acc + getCircuitCount(p), 0);
    let mono = 0;
    let bi = 0;
    let tri = 0;
    let res = 0;
    let com = 0;
    let ind = 0;

    for (const p of projects) {
      if (p.sistema === "monofasico") mono++;
      else if (p.sistema === "bifasico") bi++;
      else if (p.sistema === "trifasico") tri++;

      if (p.tipo_local === "residencial") res++;
      else if (p.tipo_local === "comercial") com++;
      else if (p.tipo_local === "industrial") ind++;
    }

    let predominante = "—";
    if (projects.length > 0) {
      const ranked = [
        { label: "Trifásico", count: tri },
        { label: "Bifásico", count: bi },
        { label: "Monofásico", count: mono },
      ].sort((a, b) => b.count - a.count);
      predominante = ranked[0].label;
    }

    const mediaCircuitos = projects.length > 0 ? totalCircuitos / projects.length : 0;

    return { totalCircuitos, mono, bi, tri, res, com, ind, predominante, mediaCircuitos };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      const sisLabel = (SISTEMA_LABEL[p.sistema] ?? p.sistema).toLowerCase();
      const locLabel = (LOCAL_LABEL[p.tipo_local] ?? p.tipo_local).toLowerCase();
      return (
        p.nome_obra.toLowerCase().includes(q) ||
        sisLabel.includes(q) ||
        locLabel.includes(q) ||
        `${p.tensao_nominal}v`.includes(q)
      );
    });
  }, [projects, busca]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setCreating(true);
    try {
      const created = await apiFetch<Project>("/v1/projects", {
        method: "POST",
        body: JSON.stringify({
          nome_obra: nomeObra.trim(),
          tipo_local: tipoLocal,
          sistema,
          tensao_nominal: tensao,
        }),
      });
      router.push(`/projeto/${created.id}`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao criar projeto.");
      setCreating(false);
    }
  }

  async function handleCreateFromTemplate(e: FormEvent) {
    e.preventDefault();
    if (!selectedTpl) return;
    setErroTpl("");
    const trimmed = tplNomeObra.trim();
    if (trimmed.length < 2) {
      setErroTpl("Informe um nome de obra com pelo menos 2 caracteres.");
      return;
    }
    setCreatingTpl(true);
    try {
      const created = await apiFetch<Project>(`/v1/projects/from-template/${selectedTpl.key}`, {
        method: "POST",
        body: JSON.stringify({ nome_obra: trimmed }),
      });
      router.push(`/projeto/${created.id}`);
    } catch (err) {
      setErroTpl(err instanceof Error ? err.message : "Erro ao criar obra a partir do modelo.");
      setCreatingTpl(false);
    }
  }

  async function handleDelete(id: string) {
    setErroLista("");
    setDeletingId(id);
    try {
      await apiFetch(`/v1/projects/${id}`, { method: "DELETE" });
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setErroLista(err instanceof Error ? err.message : "Erro ao excluir projeto.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await apiFetch("/v1/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
    }
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-400">
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/95 px-4 py-3 text-xs">
          <span className="h-2 w-2 animate-pulse rounded-full bg-blue-400" />
          Carregando painel...
        </div>
      </main>
    );
  }

  const firstName = user.nome.trim().split(/\s+/)[0] || user.nome;
  const avatarInitial = (user.nome.trim().charAt(0) || user.email.charAt(0) || "U").toUpperCase();

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-white">CalcElétrica</span>
              <span className="hidden rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300 sm:inline">
                NBR 5410
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/perfil"
              className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 px-3 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21a8 8 0 0 0-16 0" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span className="hidden sm:inline">Minha Conta</span>
            </Link>
            <Link
              href="/diagramas"
              className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 px-3 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M7 8h10M7 12h4M15 12h2M7 16h10" />
              </svg>
              <span className="hidden sm:inline">Diagramas</span>
            </Link>
            <div className="hidden items-center gap-2.5 sm:flex">
              <div className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-[11px] font-semibold text-slate-200">
                {avatarInitial}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-medium text-slate-200">{user.nome}</p>
                <p className="text-[10.5px] text-slate-500">{user.email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 px-3 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:opacity-50"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              {loggingOut ? "Saindo..." : "Sair"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <p className="text-xs font-medium text-slate-400">Painel de projetos</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              O que vamos calcular hoje, <span className="text-blue-400">{firstName}</span>?
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Crie uma nova obra do zero, parta de um modelo pronto ou retome um quadro salvo.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {fmtNum(projects.length)} {projects.length === 1 ? "obra salva" : "obras salvas"}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Projetos Salvos
              </span>
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <line x1="7" y1="9" x2="17" y2="9" />
                  <line x1="7" y1="15" x2="17" y2="15" />
                </svg>
              </div>
            </div>
            <p className="mt-2 font-mono text-xl font-bold tracking-tight text-blue-300 tabular-nums">
              {fmtNum(projects.length)}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">Quadros disponíveis na conta</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Circuitos Totais
              </span>
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
              </div>
            </div>
            <p className="mt-2 font-mono text-xl font-bold tracking-tight text-emerald-300 tabular-nums">
              {fmtNum(stats.totalCircuitos)}
            </p>
            <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
              {projects.length > 0
                ? `Média de ${fmtNum(stats.mediaCircuitos, 1)} por obra`
                : "Nenhum circuito ainda"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Sistema Mais Usado
              </span>
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="3" x2="12" y2="21" />
                  <path d="M5 7h14" />
                  <path d="M5 7l-3 7h6l-3-7z" />
                  <path d="M19 7l-3 7h6l-3-7z" />
                </svg>
              </div>
            </div>
            <p className="mt-2 text-xl font-bold tracking-tight text-white">
              {stats.predominante}
            </p>
            <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
              {fmtNum(stats.tri)} Tri • {fmtNum(stats.bi)} Bi • {fmtNum(stats.mono)} Mono
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg shadow-black/15">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Obras Residenciais
              </span>
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/70 text-slate-300">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 10.5L12 3l9 7.5" />
                  <path d="M5 9.5V21h14V9.5" />
                </svg>
              </div>
            </div>
            <p className="mt-2 font-mono text-xl font-bold tracking-tight text-white tabular-nums">
              {fmtNum(stats.res)}
            </p>
            <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
              {fmtNum(stats.com)} com. • {fmtNum(stats.ind)} ind.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/10 text-blue-400">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Nova obra</h2>
                <p className="text-[11px] text-slate-400">
                  Defina o padrão de entrada inicial para abrir o quadro em branco
                </p>
              </div>
            </div>

            <span className="rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-blue-300">
              Início rápido
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <label className="text-xs text-slate-400 sm:col-span-2 lg:col-span-4">
              Nome da obra
              <input
                type="text"
                required
                minLength={2}
                value={nomeObra}
                onChange={(e) => setNomeObra(e.target.value)}
                placeholder="ex: Casa Silva — QDC Principal"
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="text-xs text-slate-400 lg:col-span-2">
              Tipo de local
              <select
                value={tipoLocal}
                onChange={(e) => setTipoLocal(e.target.value)}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                <option value="residencial">Residencial</option>
                <option value="comercial">Comercial</option>
                <option value="industrial">Industrial</option>
              </select>
            </label>

            <label className="text-xs text-slate-400 lg:col-span-2">
              Sistema
              <select
                value={sistema}
                onChange={(e) => setSistema(e.target.value)}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                <option value="monofasico">Monofásico</option>
                <option value="bifasico">Bifásico</option>
                <option value="trifasico">Trifásico</option>
              </select>
            </label>

            <label className="text-xs text-slate-400 lg:col-span-2">
              Tensão nominal
              <select
                value={tensao}
                onChange={(e) => setTensao(Number(e.target.value))}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-sm tabular-nums text-slate-100 transition focus:border-blue-500 focus:outline-none"
              >
                <option value={127}>127V</option>
                <option value={220}>220V</option>
                <option value={380}>380V</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex h-[38px] items-center justify-center gap-1.5 self-end rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2 lg:col-span-2"
            >
              {creating ? "Criando..." : "Iniciar projeto"}
              {!creating && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              )}
            </button>
          </div>

          {erro && (
            <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {erro}
            </p>
          )}
        </form>

        {templates.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">Começar com uma obra-modelo</h2>
                  <p className="text-[11px] text-slate-400">
                    Circuitos típicos NBR 5410 (127/220V) já preenchidos para editar livremente
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-300">
                {templates.length} modelos
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {templates.map((tpl) => {
                const sisBadge =
                  SISTEMA_BADGE[tpl.sistema] ?? "border-slate-700 bg-slate-800/80 text-slate-300";

                return (
                  <div
                    key={tpl.key}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-slate-700"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-300">
                          <TemplateIcon templateKey={tpl.key} />
                        </div>
                        <span
                          className={
                            "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold " +
                            sisBadge
                          }
                        >
                          {SISTEMA_LABEL[tpl.sistema] ?? tpl.sistema} • {tpl.tensao_nominal}V
                        </span>
                      </div>

                      <h3 className="mt-3 text-sm font-semibold text-white">{tpl.titulo}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">{tpl.descricao}</p>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono text-slate-300 tabular-nums">
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5">
                          {LOCAL_LABEL[tpl.tipo_local] ?? tpl.tipo_local}
                        </span>
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5">
                          {tpl.circuit_count} circuitos
                        </span>
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-blue-300">
                          {fmtNum(tpl.total_power_w / 1000, 1)} kW
                        </span>
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-400">
                          Ramal {fmtNum(tpl.distancia_entrada_m, 0)} m
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1">
                        {tpl.highlights.map((item) => (
                          <span
                            key={item}
                            className="rounded-md bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-400"
                          >
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setErroTpl("");
                        setTplNomeObra(tpl.nome_obra_padrao);
                        setSelectedTpl(tpl);
                      }}
                      className="inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 text-xs font-semibold text-blue-300 transition hover:border-blue-500/50 hover:bg-blue-500/20"
                    >
                      Usar modelo
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 shadow-lg shadow-black/20">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/70 text-slate-300">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Projetos salvos</h2>
                <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-[10.5px] font-medium text-slate-300 tabular-nums">
                  {filteredProjects.length}
                </span>
              </div>
            </div>

            {projects.length > 0 && (
              <div className="relative w-full sm:w-64">
                <svg
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar por obra ou sistema..."
                  className="h-[34px] w-full rounded-lg border border-slate-700 bg-slate-950/80 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {erroLista && (
            <p className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {erroLista}
            </p>
          )}

          {projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-300">Nenhuma obra cadastrada ainda</p>
              <p className="mt-1 text-xs text-slate-500">
                Preencha o formulário acima ou escolha uma obra-modelo para começar.
              </p>
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 px-4 py-6 text-center text-xs text-slate-500">
              Nenhum projeto encontrado para &ldquo;{busca.trim()}&rdquo;.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredProjects.map((p) => {
                const qtd = getCircuitCount(p);
                const sisBadge =
                  SISTEMA_BADGE[p.sistema] ?? "border-slate-700 bg-slate-800/80 text-slate-300";
                const confirming = confirmDeleteId === p.id;
                const isDeleting = deletingId === p.id;

                return (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-slate-700"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Link
                          href={`/projeto/${p.id}`}
                          className="text-sm font-semibold text-white transition hover:text-blue-400"
                        >
                          {p.nome_obra}
                        </Link>
                        <span
                          className={
                            "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold " +
                            sisBadge
                          }
                        >
                          {SISTEMA_LABEL[p.sistema] ?? p.sistema} • {p.tensao_nominal}V
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-300">
                          {LOCAL_LABEL[p.tipo_local] ?? p.tipo_local}
                        </span>
                        <span className="text-slate-700">•</span>
                        <span className="font-mono tabular-nums">
                          {fmtNum(qtd)} {qtd === 1 ? "circuito" : "circuitos"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-slate-800/70 pt-3">
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDelete(p.id)}
                            className="h-[30px] rounded-md bg-red-600 px-2.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
                          >
                            {isDeleting ? "Excluindo..." : "Confirmar exclusão"}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-[30px] rounded-md border border-slate-700 bg-slate-800/80 px-2.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setErroLista("");
                              setConfirmDeleteId(p.id);
                            }}
                            className="h-[30px] rounded-md px-2.5 text-xs font-medium text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
                          >
                            Excluir
                          </button>
                          <Link
                            href={`/projeto/${p.id}`}
                            className="inline-flex h-[30px] items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 text-xs font-semibold text-blue-300 transition hover:border-blue-500/50 hover:bg-blue-500/20"
                          >
                            Abrir
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="5" y1="12" x2="19" y2="12" />
                              <polyline points="12 5 19 12 12 19" />
                            </svg>
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {selectedTpl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!creatingTpl) {
              setSelectedTpl(null);
              setErroTpl("");
            }
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="tpl-modal-title"
            onSubmit={handleCreateFromTemplate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl shadow-black/40"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div>
                <h2 id="tpl-modal-title" className="text-base font-semibold text-white">
                  Criar a partir de modelo
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {selectedTpl.titulo} • {selectedTpl.circuit_count} circuitos ({fmtNum(selectedTpl.total_power_w / 1000, 1)} kW)
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                disabled={creatingTpl}
                onClick={() => {
                  setSelectedTpl(null);
                  setErroTpl("");
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <label className="mt-4 block text-xs text-slate-400">
              Nome da nova obra
              <input
                type="text"
                autoFocus
                required
                minLength={2}
                maxLength={150}
                value={tplNomeObra}
                onChange={(e) => setTplNomeObra(e.target.value)}
                placeholder="ex: Residência Santos — QDC"
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <p className="mt-2.5 text-[11px] text-slate-500">
              O sistema ({SISTEMA_LABEL[selectedTpl.sistema] ?? selectedTpl.sistema} {selectedTpl.tensao_nominal}V), ramal de {fmtNum(selectedTpl.distancia_entrada_m, 0)} m e todos os {selectedTpl.circuit_count} circuitos serão copiados para edição livre.
            </p>

            {erroTpl && (
              <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {erroTpl}
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-800/80 pt-4">
              <button
                type="button"
                disabled={creatingTpl}
                onClick={() => {
                  setSelectedTpl(null);
                  setErroTpl("");
                }}
                className="inline-flex h-[36px] items-center rounded-lg border border-slate-700 bg-slate-900/95 px-3.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creatingTpl}
                className="inline-flex h-[36px] items-center rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                {creatingTpl ? "Criando obra..." : "Criar e abrir"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
