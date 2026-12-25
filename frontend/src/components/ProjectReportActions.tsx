"use client";

import { FileDown, FileText, Save, Upload } from "lucide-react";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import { API_BASE, apiDownloadBlob, apiFetch, apiUpload } from "@/lib/api";

interface LogoStatus {
  has_logo: boolean;
  size_bytes: number | null;
  updated_at: number | null;
}

interface RtProfile {
  rt_nome: string | null;
  rt_registro: string | null;
}

type QdcOrientation = "auto" | "always" | "never";

interface ProjectReportActionsProps {
  projectId: string;
  nomeObra: string;
}

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const LEGACY_RT_STORAGE_KEY = "calceletrica:pdf_rt";

function fmtKb(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
}

function buildFallbackFilename(nomeObra: string): string {
  const slug = nomeObra
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `memorial-${slug || "obra"}.pdf`;
}

export function ProjectReportActions({ projectId, nomeObra }: ProjectReportActionsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectStorageKey = `calceletrica:pdf_project:${projectId}`;

  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<LogoStatus>({
    has_logo: false,
    size_bytes: null,
    updated_at: null,
  });

  const [cliente, setCliente] = useState("");
  const [rtNome, setRtNome] = useState("");
  const [rtRegistro, setRtRegistro] = useState("");
  const [savedRt, setSavedRt] = useState<{ rtNome: string; rtRegistro: string }>({
    rtNome: "",
    rtRegistro: "",
  });
  const [observacoes, setObservacoes] = useState("");
  const [qdcLandscape, setQdcLandscape] = useState<QdcOrientation>("auto");

  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [savingRt, setSavingRt] = useState(false);
  const [rtFeedback, setRtFeedback] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function refreshStatus() {
    try {
      const data = await apiFetch<LogoStatus>("/v1/profile/logo/status");
      setStatus(data);
    } catch {
      // Mantém o último estado conhecido
    }
  }

  async function loadRtProfile() {
    try {
      const data = await apiFetch<RtProfile>("/v1/profile/rt");
      const dbNome = data.rt_nome ?? "";
      const dbReg = data.rt_registro ?? "";
      setSavedRt({ rtNome: dbNome, rtRegistro: dbReg });

      if (dbNome || dbReg) {
        setRtNome(dbNome);
        setRtRegistro(dbReg);
        return;
      }

      // Versões antigas guardavam o RT só no navegador
      try {
        const legacyRaw = window.localStorage.getItem(LEGACY_RT_STORAGE_KEY);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw) as { rtNome?: string; rtRegistro?: string };
          if (parsed.rtNome || parsed.rtRegistro) {
            setRtNome(parsed.rtNome ?? "");
            setRtRegistro(parsed.rtRegistro ?? "");
            setRtFeedback({
              kind: "info",
              text: "RT recuperado deste navegador. Salve para gravar na conta.",
            });
          }
        }
      } catch {
        // Ignora indisponibilidade de localStorage
      }
    } catch {
      // Campos continuam editáveis sem os dados da conta
    }
  }

  function saveProjectPrefs(next: {
    cliente: string;
    observacoes: string;
    qdcLandscape: QdcOrientation;
  }) {
    try {
      window.localStorage.setItem(projectStorageKey, JSON.stringify(next));
    } catch {
      // Ignora indisponibilidade de localStorage
    }
  }

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      const [logoRes, rtRes] = await Promise.allSettled([
        apiFetch<LogoStatus>("/v1/profile/logo/status"),
        apiFetch<RtProfile>("/v1/profile/rt"),
      ]);
      if (!active) return;

      if (logoRes.status === "fulfilled") {
        setStatus(logoRes.value);
      }

      if (rtRes.status === "fulfilled") {
        const dbNome = rtRes.value.rt_nome ?? "";
        const dbReg = rtRes.value.rt_registro ?? "";
        setSavedRt({ rtNome: dbNome, rtRegistro: dbReg });

        if (dbNome || dbReg) {
          setRtNome(dbNome);
          setRtRegistro(dbReg);
        } else {
          try {
            const legacyRaw = window.localStorage.getItem(LEGACY_RT_STORAGE_KEY);
            if (legacyRaw) {
              const parsed = JSON.parse(legacyRaw) as { rtNome?: string; rtRegistro?: string };
              if (parsed.rtNome || parsed.rtRegistro) {
                setRtNome(parsed.rtNome ?? "");
                setRtRegistro(parsed.rtRegistro ?? "");
                setRtFeedback({
                  kind: "info",
                  text: "RT recuperado deste navegador. Salve para gravar na conta.",
                });
              }
            }
          } catch {
            // Ignora indisponibilidade de localStorage
          }
        }
      }
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedProj = window.localStorage.getItem(projectStorageKey);
        const parsed = savedProj
          ? (JSON.parse(savedProj) as {
              cliente?: string;
              observacoes?: string;
              qdcLandscape?: QdcOrientation;
            })
          : {};
        setCliente(parsed.cliente ?? "");
        setObservacoes(parsed.observacoes ?? "");
        setQdcLandscape(
          parsed.qdcLandscape === "always" || parsed.qdcLandscape === "never"
            ? parsed.qdcLandscape
            : "auto"
        );
      } catch {
        // Ignora indisponibilidade de localStorage
      }
    });
    return () => {
      active = false;
    };
  }, [projectStorageKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setConfirmRemove(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setFeedback(null);
    if (!ALLOWED_TYPES.has(file.type)) {
      setFeedback({ kind: "err", text: "Formato não aceito. Use PNG, JPEG ou WebP." });
      return;
    }
    if (file.size > MAX_BYTES) {
      setFeedback({ kind: "err", text: "A imagem passa de 2 MB." });
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await apiUpload("/v1/profile/logo", fd, "POST");
      await refreshStatus();
      setConfirmRemove(false);
      setFeedback({ kind: "ok", text: "Logo salva." });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Não foi possível enviar a logo.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveLogo() {
    setFeedback(null);
    setRemoving(true);
    try {
      await apiFetch("/v1/profile/logo", { method: "DELETE" });
      setStatus({ has_logo: false, size_bytes: null, updated_at: null });
      setConfirmRemove(false);
      setFeedback({ kind: "ok", text: "Logo removida." });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Não foi possível remover a logo.",
      });
    } finally {
      setRemoving(false);
    }
  }

  async function handleSaveRt() {
    setRtFeedback(null);
    setSavingRt(true);
    try {
      const updated = await apiFetch<RtProfile>("/v1/profile/rt", {
        method: "PUT",
        body: JSON.stringify({
          rt_nome: rtNome.trim() || null,
          rt_registro: rtRegistro.trim() || null,
        }),
      });
      const nextNome = updated.rt_nome ?? "";
      const nextReg = updated.rt_registro ?? "";
      setRtNome(nextNome);
      setRtRegistro(nextReg);
      setSavedRt({ rtNome: nextNome, rtRegistro: nextReg });
      try {
        window.localStorage.removeItem(LEGACY_RT_STORAGE_KEY);
      } catch {
        // Ignora indisponibilidade de localStorage
      }
      setRtFeedback({ kind: "ok", text: "Responsável técnico salvo." });
    } catch (err) {
      setRtFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Não foi possível salvar o responsável técnico.",
      });
    } finally {
      setSavingRt(false);
    }
  }

  async function handleExportPdf() {
    setExporting(true);
    setToast(null);
    try {
      const fallback = buildFallbackFilename(nomeObra);
      const { blob, filename } = await apiDownloadBlob(`/v1/projects/${projectId}/pdf`, fallback, {
        method: "POST",
        body: {
          cliente: cliente.trim() || null,
          rt_nome: rtNome.trim() || null,
          rt_registro: rtRegistro.trim() || null,
          observacoes: observacoes.trim() || null,
          qdc_landscape: qdcLandscape,
        },
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setToast({ kind: "ok", text: "Memorial exportado." });
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Não foi possível gerar o PDF.",
      });
    } finally {
      setExporting(false);
    }
  }

  const rtDirty = rtNome.trim() !== savedRt.rtNome || rtRegistro.trim() !== savedRt.rtRegistro;

  function fechar() {
    setOpen(false);
    setConfirmRemove(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFeedback(null);
          setConfirmRemove(false);
          setOpen(true);
          refreshStatus();
          if (!rtDirty) loadRtProfile();
        }}
        className="btn"
      >
        <FileText size={16} aria-hidden="true" />
        Dados do memorial
      </button>

      <button type="button" onClick={handleExportPdf} disabled={exporting} className="btn btn-primary">
        <FileDown size={16} aria-hidden="true" />
        {exporting ? "Gerando PDF..." : "Exportar PDF"}
      </button>

      {toast && (
        <div role="status" className={"notice fixed bottom-5 right-5 z-50 " + (toast.kind === "ok" ? "bg-graphite text-white" : "notice-error")}>
          {toast.text}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-graphite/40 p-4" onClick={fechar}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="memorial-titulo"
            className="panel shadow-xl max-h-[90vh] w-full max-w-xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <h2 id="memorial-titulo" className="panel-title">
                Dados do memorial
              </h2>
            </div>

            <div className="space-y-3 p-4">
              <label className="field">
                Cliente
                <input
                  type="text"
                  maxLength={120}
                  value={cliente}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCliente(v);
                    saveProjectPrefs({ cliente: v, observacoes, qdcLandscape });
                  }}
                  className="control"
                />
              </label>

              <label className="field">
                Observações
                <textarea
                  rows={3}
                  maxLength={800}
                  value={observacoes}
                  onChange={(e) => {
                    const v = e.target.value;
                    setObservacoes(v);
                    saveProjectPrefs({ cliente, observacoes: v, qdcLandscape });
                  }}
                  placeholder="Ex.: Esquema TN-S. Eletrodutos de PVC embutidos em alvenaria."
                  className="control resize-none"
                />
                <span className="mt-1 block text-right font-normal tabular-nums text-ink-3">{observacoes.length}/800</span>
              </label>

              <label className="field">
                Diagrama do quadro
                <select
                  value={qdcLandscape}
                  onChange={(e) => {
                    const v = e.target.value as QdcOrientation;
                    setQdcLandscape(v);
                    saveProjectPrefs({ cliente, observacoes, qdcLandscape: v });
                  }}
                  className="control"
                >
                  <option value="auto">Folha paisagem a partir de 36 módulos</option>
                  <option value="always">Sempre em folha paisagem</option>
                  <option value="never">Sempre em retrato, junto do texto</option>
                </select>
              </label>
            </div>

            <div className="space-y-3 border-t border-line p-4">
              <h3 className="text-[13px] font-semibold">Responsável técnico</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field">
                  Nome do RT
                  <input
                    type="text"
                    maxLength={120}
                    value={rtNome}
                    onChange={(e) => {
                      setRtNome(e.target.value);
                      setRtFeedback(null);
                    }}
                    className="control"
                  />
                </label>
                <label className="field">
                  Registro (CREA ou CRT)
                  <input
                    type="text"
                    maxLength={60}
                    value={rtRegistro}
                    onChange={(e) => {
                      setRtRegistro(e.target.value);
                      setRtFeedback(null);
                    }}
                    placeholder="Ex.: CREA-SP 0000000000"
                    className="control"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p role="status" className={"text-xs " + (rtFeedback?.kind === "err" ? "text-danger" : "text-ink-3")}>
                  {rtFeedback?.text ?? (rtDirty ? "Alteração válida só para este PDF até ser salva." : "Usado em todas as obras da conta.")}
                </p>
                <button type="button" disabled={savingRt || !rtDirty} onClick={handleSaveRt} className="btn btn-sm">
                  <Save size={14} aria-hidden="true" />
                  {savingRt ? "Salvando..." : "Salvar RT"}
                </button>
              </div>
            </div>

            <div className="space-y-3 border-t border-line p-4">
              <h3 className="text-[13px] font-semibold">Logo no cabeçalho</h3>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-52 items-center justify-center rounded border border-line bg-white p-2 text-xs text-ink-3">
                  {status.has_logo && status.updated_at ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`${API_BASE}/v1/profile/logo?t=${status.updated_at}`} alt="Logo da empresa" className="max-h-16 max-w-full object-contain" />
                  ) : (
                    "Nenhuma logo cadastrada"
                  )}
                </div>
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleFileSelect} />
                <div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={uploading} onClick={() => fileInputRef.current?.click()} className="btn btn-sm">
                      <Upload size={14} aria-hidden="true" />
                      {uploading ? "Enviando..." : status.has_logo ? "Trocar logo" : "Enviar logo"}
                    </button>
                    {status.has_logo &&
                      (confirmRemove ? (
                        <>
                          <button type="button" disabled={removing} onClick={handleRemoveLogo} className="btn btn-sm btn-danger">
                            {removing ? "Removendo..." : "Remover logo"}
                          </button>
                          <button type="button" disabled={removing} onClick={() => setConfirmRemove(false)} className="btn btn-sm">
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmRemove(true)} className="btn btn-sm text-danger">
                          Remover
                        </button>
                      ))}
                  </div>
                  <p role="status" className={"mt-2 text-xs tabular-nums " + (feedback?.kind === "err" ? "text-danger" : "text-ink-3")}>
                    {feedback?.text ?? (status.has_logo ? `PNG, ${fmtKb(status.size_bytes)}` : "PNG, JPEG ou WebP, até 2 MB.")}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
              <button type="button" onClick={fechar} className="btn">
                Fechar
              </button>
              <button type="button" disabled={exporting} onClick={handleExportPdf} className="btn btn-primary">
                <FileDown size={16} aria-hidden="true" />
                {exporting ? "Gerando PDF..." : "Exportar PDF"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
