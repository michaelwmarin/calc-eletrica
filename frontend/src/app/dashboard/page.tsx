"use client";

import { FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CopyPlus, Plus, Search, Trash2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { apiFetch } from "@/lib/api";
import { LOCAL_LABEL, SISTEMA_LABEL, fmtNum } from "@/lib/format";

interface User {
  is_admin: boolean;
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
}

function getCircuitCount(project: Project): number {
  return project.circuits?.length ?? 0;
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

  const closeTemplateModal = useCallback(() => {
    setSelectedTpl(null);
    setTplNomeObra("");
    setErroTpl("");
  }, []);

  // Ao navegar, o Next.js oculta a página sem desmontá-la (cacheComponents) e o estado sobrevive.
  // A limpeza roda ao ocultar, para o modal não reaparecer aberto nem os botões travados em "Criando...".
  useLayoutEffect(() => {
    return () => {
      closeTemplateModal();
      setCreatingTpl(false);
      setCreating(false);
    };
  }, [closeTemplateModal]);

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
      if (e.key === "Escape" && !creatingTpl) closeTemplateModal();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTpl, creatingTpl, closeTemplateModal]);

  const totalCircuitos = projects.reduce((acc, p) => acc + getCircuitCount(p), 0);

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
      setNomeObra("");
      router.push(`/projeto/${created.id}`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível criar a obra.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateFromTemplate(e: FormEvent) {
    e.preventDefault();
    if (!selectedTpl) return;
    setErroTpl("");
    const trimmed = tplNomeObra.trim();
    if (trimmed.length < 2) {
      setErroTpl("O nome da obra deve ter pelo menos 2 caracteres.");
      return;
    }
    setCreatingTpl(true);
    try {
      const created = await apiFetch<Project>(`/v1/projects/from-template/${selectedTpl.key}`, {
        method: "POST",
        body: JSON.stringify({ nome_obra: trimmed }),
      });
      closeTemplateModal();
      router.push(`/projeto/${created.id}`);
    } catch (err) {
      setErroTpl(err instanceof Error ? err.message : "Não foi possível criar a obra.");
    } finally {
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
      setErroLista(err instanceof Error ? err.message : "Não foi possível excluir a obra.");
    } finally {
      setDeletingId(null);
    }
  }

  if (!user) {
    return (
      <main className="min-h-screen">
        <AppHeader active="obras" isAdmin={false} />
        <p className="mx-auto max-w-[1400px] px-4 py-8 text-sm text-ink-3 sm:px-6">Carregando...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <AppHeader active="obras" userName={user.nome} isAdmin={user.is_admin} />

      <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Obras</h1>
          {projects.length > 0 && (
            <p className="text-[13px] tabular-nums text-ink-3">
              {fmtNum(projects.length)} {projects.length === 1 ? "obra" : "obras"}, {fmtNum(totalCircuitos)}{" "}
              {totalCircuitos === 1 ? "circuito" : "circuitos"}
            </p>
          )}
        </div>

        <form onSubmit={handleCreate} className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Nova obra</h2>
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-12">
            <label className="field sm:col-span-2 lg:col-span-4">
              Nome da obra
              <input
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={nomeObra}
                onChange={(e) => setNomeObra(e.target.value)}
                placeholder="Ex.: Edifício Aroeira, apto 52"
                className="control"
              />
            </label>

            <label className="field lg:col-span-2">
              Uso
              <select value={tipoLocal} onChange={(e) => setTipoLocal(e.target.value)} className="control">
                <option value="residencial">Residencial</option>
                <option value="comercial">Comercial</option>
                <option value="industrial">Industrial</option>
              </select>
            </label>

            <label className="field lg:col-span-2">
              Sistema
              <select value={sistema} onChange={(e) => setSistema(e.target.value)} className="control">
                <option value="monofasico">Monofásico</option>
                <option value="bifasico">Bifásico</option>
                <option value="trifasico">Trifásico</option>
              </select>
            </label>

            <label className="field lg:col-span-2">
              Tensão nominal
              <select value={tensao} onChange={(e) => setTensao(Number(e.target.value))} className="control">
                <option value={127}>127 V</option>
                <option value={220}>220 V</option>
                <option value={380}>380 V</option>
              </select>
            </label>

            <button type="submit" disabled={creating} className="btn btn-primary self-end sm:col-span-2 lg:col-span-2">
              <Plus size={16} aria-hidden="true" />
              {creating ? "Criando..." : "Criar obra"}
            </button>

            {erro && (
              <p role="alert" className="notice notice-error col-span-full">
                {erro}
              </p>
            )}
          </div>
        </form>

        <section className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Obras cadastradas</h2>
            {projects.length > 0 && (
              <div className="relative w-full sm:w-72">
                <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  aria-label="Filtrar obras"
                  placeholder="Filtrar por nome, uso ou sistema"
                  className="control mt-0! pl-9!"
                />
              </div>
            )}
          </div>

          {erroLista && (
            <p role="alert" className="notice notice-error m-4">
              {erroLista}
            </p>
          )}

          {projects.length === 0 ? (
            <p className="p-4 text-[13px] text-ink-3">Nenhuma obra cadastrada.</p>
          ) : filteredProjects.length === 0 ? (
            <p className="p-4 text-[13px] text-ink-3">Nenhuma obra corresponde ao filtro.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-full">Obra</th>
                    <th>Uso</th>
                    <th>Sistema</th>
                    <th className="num">Tensão (V)</th>
                    <th className="num">Circuitos</th>
                    <th className="num">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProjects.map((p) => {
                    const isDeleting = deletingId === p.id;
                    return (
                      <tr key={p.id}>
                        <td className="min-w-56">
                          <Link href={`/projeto/${p.id}`} className="link">
                            {p.nome_obra}
                          </Link>
                        </td>
                        <td>{LOCAL_LABEL[p.tipo_local] ?? p.tipo_local}</td>
                        <td>
                          <span className="badge">{SISTEMA_LABEL[p.sistema] ?? p.sistema}</span>
                        </td>
                        <td className="num">{p.tensao_nominal}</td>
                        <td className="num">{fmtNum(getCircuitCount(p))}</td>
                        <td className="num">
                          {confirmDeleteId === p.id ? (
                            <span className="inline-flex gap-2">
                              <button type="button" disabled={isDeleting} onClick={() => handleDelete(p.id)} className="btn btn-sm btn-danger">
                                {isDeleting ? "Excluindo..." : "Excluir obra"}
                              </button>
                              <button type="button" disabled={isDeleting} onClick={() => setConfirmDeleteId(null)} className="btn btn-sm">
                                Cancelar
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setErroLista("");
                                setConfirmDeleteId(p.id);
                              }}
                              className="icon-btn icon-btn-danger"
                              aria-label={`Excluir ${p.nome_obra}`}
                              title="Excluir"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {templates.length > 0 && (
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Obras-modelo</h2>
              <p className="text-xs text-ink-3">Circuitos típicos em 127/220 V. A cópia pode ser editada.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-full">Modelo</th>
                    <th>Sistema</th>
                    <th className="num">Circuitos</th>
                    <th className="num">Instalada (kW)</th>
                    <th className="num">Alimentador (m)</th>
                    <th className="num">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {templates.map((tpl) => (
                    <tr key={tpl.key}>
                      <td className="min-w-72">
                        <span className="font-medium">{tpl.titulo}</span>
                        <span className="mt-0.5 block text-xs text-ink-3">{tpl.descricao}</span>
                      </td>
                      <td>
                        <span className="badge">{SISTEMA_LABEL[tpl.sistema] ?? tpl.sistema}</span>
                      </td>
                      <td className="num">{tpl.circuit_count}</td>
                      <td className="num">{fmtNum(tpl.total_power_w / 1000, 1, 1)}</td>
                      <td className="num">{fmtNum(tpl.distancia_entrada_m)}</td>
                      <td className="num">
                        <button
                          type="button"
                          onClick={() => {
                            setErroTpl("");
                            setTplNomeObra(tpl.nome_obra_padrao);
                            setSelectedTpl(tpl);
                          }}
                          className="btn btn-sm"
                        >
                          <CopyPlus size={14} aria-hidden="true" />
                          Usar modelo
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {selectedTpl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-graphite/40 p-4"
          onClick={() => {
            if (!creatingTpl) closeTemplateModal();
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="tpl-modal-title"
            onSubmit={handleCreateFromTemplate}
            onClick={(e) => e.stopPropagation()}
            className="panel w-full max-w-md shadow-xl"
          >
            <div className="panel-head">
              <h2 id="tpl-modal-title" className="panel-title">
                Nova obra a partir de modelo
              </h2>
            </div>
            <div className="space-y-3 p-4">
              <p className="text-[13px] text-ink-2">
                {selectedTpl.titulo}: {SISTEMA_LABEL[selectedTpl.sistema]?.toLowerCase() ?? selectedTpl.sistema}{" "}
                {selectedTpl.tensao_nominal} V, {selectedTpl.circuit_count} circuitos,{" "}
                {fmtNum(selectedTpl.total_power_w / 1000, 1, 1)} kW instalados, alimentador de{" "}
                {fmtNum(selectedTpl.distancia_entrada_m)} m.
              </p>
              <label className="field">
                Nome da obra
                <input
                  type="text"
                  autoFocus
                  required
                  minLength={2}
                  maxLength={150}
                  value={tplNomeObra}
                  onChange={(e) => setTplNomeObra(e.target.value)}
                  className="control"
                />
              </label>
              {erroTpl && (
                <p role="alert" className="notice notice-error">
                  {erroTpl}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
              <button
                type="button"
                disabled={creatingTpl}
                onClick={closeTemplateModal}
                className="btn"
              >
                Cancelar
              </button>
              <button type="submit" disabled={creatingTpl} className="btn btn-primary">
                {creatingTpl ? "Criando..." : "Criar obra"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
