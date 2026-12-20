"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { apiDownloadBlob, apiFetch, apiUpload } from "@/lib/api";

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
  return `calceletrica-${slug || "projeto"}.pdf`;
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
      // Mantém estado atual silenciosamente em caso de falha em background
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

      // Migração assistida: se o banco está vazio e há dados antigos no localStorage, pré-preenche
      try {
        const legacyRaw = window.localStorage.getItem(LEGACY_RT_STORAGE_KEY);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw) as { rtNome?: string; rtRegistro?: string };
          if (parsed.rtNome || parsed.rtRegistro) {
            setRtNome(parsed.rtNome ?? "");
            setRtRegistro(parsed.rtRegistro ?? "");
            setRtFeedback({
              kind: "info",
              text: "Dados antigos encontrados neste navegador. Clique em \"Salvar na conta\" para sincronizar.",
            });
          }
        }
      } catch {
        // Ignora indisponibilidade de localStorage
      }
    } catch {
      // Mantém campos editáveis mesmo se a consulta em background falhar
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
                  text: 'Dados antigos encontrados neste navegador. Clique em "Salvar na conta" para sincronizar.',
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
      setFeedback({ kind: "err", text: "Formato inválido. Envie apenas PNG, JPEG ou WebP." });
      return;
    }
    if (file.size > MAX_BYTES) {
      setFeedback({ kind: "err", text: "A imagem deve ter no máximo 2 MB." });
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await apiUpload("/v1/profile/logo", fd, "POST");
      await refreshStatus();
      setConfirmRemove(false);
      setFeedback({ kind: "ok", text: "Logo atualizada e pronta para os próximos relatórios." });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Erro ao enviar a logo.",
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
      setFeedback({ kind: "ok", text: "Logo removida. Os PDFs usarão o emblema padrão." });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Erro ao remover a logo.",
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
      setRtFeedback({ kind: "ok", text: "Dados de RT e CREA/CRT salvos na sua conta." });
    } catch (err) {
      setRtFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Erro ao salvar dados de RT.",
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
      setToast({ kind: "ok", text: "Relatório PDF gerado com sucesso." });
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
  const hasExtras = Boolean(
    cliente.trim() || rtNome.trim() || rtRegistro.trim() || observacoes.trim() || qdcLandscape !== "auto"
  );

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
        className="inline-flex h-[38px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/95 px-3 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
        Configurar PDF
        {(status.has_logo || hasExtras) && (
          <span
            className="h-2 w-2 rounded-full bg-emerald-400"
            title="Logo ou dados adicionais configurados para o PDF"
          />
        )}
      </button>

      <button
        type="button"
        onClick={handleExportPdf}
        disabled={exporting}
        className="inline-flex h-[38px] items-center gap-2 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="12" y1="18" x2="12" y2="12" />
          <polyline points="9 15 12 18 15 15" />
        </svg>
        {exporting ? "Gerando PDF..." : "Exportar PDF"}
      </button>

      {toast && (
        <div
          role="status"
          className={
            "fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl " +
            (toast.kind === "ok"
              ? "border-emerald-500/30 bg-slate-900/95 text-emerald-300"
              : "border-red-500/30 bg-slate-900/95 text-red-300")
          }
        >
          {toast.text}
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => {
            setOpen(false);
            setConfirmRemove(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logo-modal-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl shadow-black/40"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
              <div>
                <h2 id="logo-modal-title" className="text-base font-semibold text-white">
                  Configurações do Relatório PDF
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Logo, dados opcionais do cabeçalho e layout do diagrama DIN.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => {
                  setOpen(false);
                  setConfirmRemove(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Seção Logo */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-medium text-slate-300">
                  Logo no cabeçalho A4 (fundo branco)
                </p>
                {status.has_logo && (
                  <span className="font-mono text-[10.5px] text-slate-500 tabular-nums">
                    PNG {fmtKb(status.size_bytes)}
                  </span>
                )}
              </div>
              <div className="flex h-24 items-center justify-center rounded-xl border border-slate-700 bg-white p-3">
                {status.has_logo && status.updated_at ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/v1/profile/logo?t=${status.updated_at}`}
                    alt="Logo personalizada do relatório"
                    className="max-h-16 max-w-full object-contain"
                  />
                ) : (
                  <div className="text-center text-slate-500">
                    <p className="text-xs font-semibold text-slate-700">Emblema padrão CalcElétrica</p>
                    <p className="mt-0.5 text-[11px]">PNG, JPEG ou WebP (máx. 2 MB)</p>
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleFileSelect}
              />

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-[32px] items-center rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 text-xs font-semibold text-blue-300 transition hover:border-blue-500/50 hover:bg-blue-500/20 disabled:opacity-60"
                >
                  {uploading ? "Enviando..." : status.has_logo ? "Substituir logo" : "Enviar logo"}
                </button>

                {status.has_logo &&
                  (confirmRemove ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={removing}
                        onClick={handleRemoveLogo}
                        className="h-[32px] rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
                      >
                        {removing ? "Removendo..." : "Confirmar"}
                      </button>
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => setConfirmRemove(false)}
                        className="h-[32px] rounded-lg border border-slate-700 px-2.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(true)}
                      className="h-[32px] rounded-lg px-2.5 text-xs font-medium text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
                    >
                      Remover logo
                    </button>
                  ))}
              </div>
            </div>

            {feedback && (
              <p
                className={
                  "mt-3 rounded-lg border px-3 py-2 text-xs " +
                  (feedback.kind === "ok"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-red-500/30 bg-red-500/10 text-red-300")
                }
              >
                {feedback.text}
              </p>
            )}

            {/* Seção RT sincronizada com PostgreSQL */}
            <div className="mt-5 space-y-3 border-t border-slate-800/80 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Responsável técnico (conta)
                </p>
                <span
                  className={
                    "rounded-full border px-2 py-0.5 text-[10px] font-medium " +
                    (rtDirty
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300")
                  }
                >
                  {rtDirty ? "Não salvo na conta" : "Sincronizado"}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-slate-400">
                  Responsável técnico (RT)
                  <input
                    type="text"
                    maxLength={120}
                    value={rtNome}
                    onChange={(e) => {
                      setRtNome(e.target.value);
                      setRtFeedback(null);
                    }}
                    placeholder="ex: Carlos Silva"
                    className="mt-1 h-[36px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <label className="block text-xs text-slate-400">
                  CREA / CRT
                  <input
                    type="text"
                    maxLength={60}
                    value={rtRegistro}
                    onChange={(e) => {
                      setRtRegistro(e.target.value);
                      setRtFeedback(null);
                    }}
                    placeholder="ex: CRT-SP 1234567"
                    className="mt-1 h-[36px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10.5px] text-slate-500">
                  Salvo no seu perfil para aparecer em qualquer obra ou dispositivo.
                </p>
                <button
                  type="button"
                  disabled={savingRt || !rtDirty}
                  onClick={handleSaveRt}
                  className="inline-flex h-[32px] items-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500/50 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingRt ? "Salvando..." : "Salvar na conta"}
                </button>
              </div>

              {rtFeedback && (
                <p
                  className={
                    "rounded-lg border px-3 py-2 text-xs " +
                    (rtFeedback.kind === "ok"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : rtFeedback.kind === "info"
                        ? "border-blue-500/30 bg-blue-500/10 text-blue-300"
                        : "border-red-500/30 bg-red-500/10 text-red-300")
                  }
                >
                  {rtFeedback.text}
                </p>
              )}
            </div>

            {/* Seção específica da obra */}
            <div className="mt-5 space-y-3 border-t border-slate-800/80 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Dados desta obra (opcional)
              </p>

              <label className="block text-xs text-slate-400">
                Cliente
                <input
                  type="text"
                  maxLength={120}
                  value={cliente}
                  onChange={(e) => { const v = e.target.value; setCliente(v); saveProjectPrefs({ cliente: v, observacoes, qdcLandscape }); }}
                  placeholder="ex: João da Silva / Condomínio Solar"
                  className="mt-1 h-[36px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
                />
              </label>

              <label className="block text-xs text-slate-400">
                Página do diagrama QDC
                <select
                  value={qdcLandscape}
                  onChange={(e) => { const v = e.target.value as QdcOrientation; setQdcLandscape(v); saveProjectPrefs({ cliente, observacoes, qdcLandscape: v }); }}
                  className="mt-1 h-[36px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="auto">Automático (paisagem a partir de 36 módulos DIN)</option>
                  <option value="always">Sempre em folha A4 paisagem dedicada</option>
                  <option value="never">Manter inteiro em A4 retrato</option>
                </select>
              </label>

              <label className="block text-xs text-slate-400">
                <span className="flex items-center justify-between">
                  <span>Observações da obra</span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {observacoes.length}/800
                  </span>
                </span>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={observacoes}
                  onChange={(e) => { const v = e.target.value; setObservacoes(v); saveProjectPrefs({ cliente, observacoes: v, qdcLandscape }); }}
                  placeholder="Notas sobre aterramento, eletrodutos, padrão da concessionária..."
                  className="mt-1 w-full resize-none rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-800/80 pt-4">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setConfirmRemove(false);
                }}
                className="inline-flex h-[36px] items-center rounded-lg border border-slate-700 bg-slate-900/95 px-3.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportPdf}
                className="inline-flex h-[36px] items-center rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                {exporting ? "Gerando..." : "Baixar PDF"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
