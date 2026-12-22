"use client";

import Image from "next/image";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { ImageIcon, KeyRound, PenLine, Save, Trash2, Upload, UserRound, type LucideIcon } from "lucide-react";
import { apiFetch, apiUpload } from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";

interface UserProfile {
  id: string;
  nome: string;
  email: string;
  role: string;
  rt_nome: string | null;
  rt_registro: string | null;
}

interface RtProfile {
  rt_nome: string | null;
  rt_registro: string | null;
}

interface LogoStatus {
  has_logo: boolean;
  size_bytes: number | null;
  updated_at: number | null;
}

function PanelHead({ icone: Icone, titulo, descricao }: { icone: LucideIcon; titulo: string; descricao: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-5 py-4">
      <span className="icon-box" aria-hidden="true">
        <Icone size={16} strokeWidth={1.75} />
      </span>
      <div>
        <h2 className="panel-title">{titulo}</h2>
        <p className="text-xs text-ink-3">{descricao}</p>
      </div>
    </div>
  );
}

function FormFooter({ feedback, label }: { feedback: string; label: string }) {
  return (
    <div className="col-span-full flex items-center justify-end gap-3">
      <p role="status" className="text-xs text-ink-2">
        {feedback}
      </p>
      <button type="submit" className="btn btn-primary">
        <Save size={16} aria-hidden="true" />
        {label}
      </button>
    </div>
  );
}

export default function PerfilPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [nome, setNome] = useState("");
  const [accountFeedback, setAccountFeedback] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState("");

  const [rtNome, setRtNome] = useState("");
  const [rtRegistro, setRtRegistro] = useState("");
  const [rtFeedback, setRtFeedback] = useState("");
  const [logoStatus, setLogoStatus] = useState<LogoStatus | null>(null);
  const [logoFeedback, setLogoFeedback] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [me, rt, logo] = await Promise.all([
          apiFetch<UserProfile>("/v1/auth/me"),
          apiFetch<RtProfile>("/v1/profile/rt"),
          apiFetch<LogoStatus>("/v1/profile/logo/status"),
        ]);
        if (!active) return;
        setUser(me);
        setNome(me.nome);
        setRtNome(rt.rt_nome ?? "");
        setRtRegistro(rt.rt_registro ?? "");
        setLogoStatus(logo);
      } catch (error) {
        if (active) setAccountFeedback(error instanceof Error ? error.message : "Não foi possível carregar os dados da conta.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  async function saveName(event: FormEvent) {
    event.preventDefault();
    setAccountFeedback("");
    try {
      const updated = await apiFetch<UserProfile>("/v1/profile/me", {
        method: "PUT",
        body: JSON.stringify({ nome }),
      });
      setUser(updated);
      setNome(updated.nome);
      setAccountFeedback("Nome salvo.");
    } catch (error) {
      setAccountFeedback(error instanceof Error ? error.message : "Não foi possível salvar o nome.");
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordFeedback("");
    if (newPassword.length < 8) {
      setPasswordFeedback("A nova senha deve ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback("As senhas não conferem.");
      return;
    }
    try {
      await apiFetch<{ status: string }>("/v1/profile/password", {
        method: "PUT",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback("Senha alterada.");
    } catch (error) {
      setPasswordFeedback(error instanceof Error ? error.message : "Não foi possível alterar a senha.");
    }
  }

  async function saveIdentity(event: FormEvent) {
    event.preventDefault();
    setRtFeedback("");
    try {
      await apiFetch<RtProfile>("/v1/profile/rt", {
        method: "PUT",
        body: JSON.stringify({ rt_nome: rtNome, rt_registro: rtRegistro }),
      });
      setRtFeedback("Responsável técnico salvo.");
    } catch (error) {
      setRtFeedback(error instanceof Error ? error.message : "Não foi possível salvar o responsável técnico.");
    }
  }

  async function refreshLogoStatus() {
    try {
      setLogoStatus(await apiFetch<LogoStatus>("/v1/profile/logo/status"));
    } catch {
      setLogoStatus(null);
    }
  }

  async function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setLogoFeedback("");
    const form = new FormData();
    form.append("file", file);
    try {
      await apiUpload("/v1/profile/logo", form);
      await refreshLogoStatus();
      setLogoFeedback("Logo salva.");
    } catch (error) {
      setLogoFeedback(error instanceof Error ? error.message : "Não foi possível enviar a logo.");
    } finally {
      event.target.value = "";
    }
  }

  async function removeLogo() {
    setLogoFeedback("");
    try {
      await apiFetch("/v1/profile/logo", { method: "DELETE" });
      await refreshLogoStatus();
      setLogoFeedback("Logo removida.");
    } catch (error) {
      setLogoFeedback(error instanceof Error ? error.message : "Não foi possível remover a logo.");
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen">
        <AppHeader active="conta" />
        <p className="mx-auto max-w-[1400px] px-4 py-8 text-sm text-ink-3 sm:px-6">Carregando...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <AppHeader active="conta" userName={user?.nome} />

      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Minha conta</h1>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="panel flex flex-col">
            <PanelHead icone={UserRound} titulo="Dados de acesso" descricao="Nome exibido no sistema e e-mail de entrada." />
            <form onSubmit={saveName} className="grid flex-1 content-between gap-4 p-5 sm:grid-cols-2">
              <label className="field">
                Nome
                <input required value={nome} onChange={(event) => setNome(event.target.value)} minLength={2} maxLength={120} className="control" />
              </label>
              <label className="field">
                E-mail
                <input value={user?.email ?? ""} readOnly className="control" />
              </label>
              <FormFooter feedback={accountFeedback} label="Salvar nome" />
            </form>
          </section>

          <section className="panel flex flex-col">
            <PanelHead icone={KeyRound} titulo="Senha" descricao="Mínimo de 8 caracteres." />
            <form onSubmit={savePassword} className="grid flex-1 content-between gap-4 p-5 sm:grid-cols-3">
              <label className="field">
                Senha atual
                <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} maxLength={128} className="control" />
              </label>
              <label className="field">
                Nova senha
                <input required type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} maxLength={128} className="control" />
              </label>
              <label className="field">
                Repetir nova senha
                <input required type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} maxLength={128} className="control" />
              </label>
              <FormFooter feedback={passwordFeedback} label="Alterar senha" />
            </form>
          </section>

          <section className="panel flex flex-col">
            <PanelHead icone={PenLine} titulo="Responsável técnico" descricao="Assina o memorial de cálculo das obras." />
            <form onSubmit={saveIdentity} className="grid flex-1 content-between gap-4 p-5 sm:grid-cols-2">
              <label className="field">
                Nome do RT
                <input value={rtNome} onChange={(event) => setRtNome(event.target.value)} maxLength={120} className="control" />
              </label>
              <label className="field">
                Registro (CREA ou CRT)
                <input value={rtRegistro} onChange={(event) => setRtRegistro(event.target.value)} maxLength={60} placeholder="Ex.: CREA-SP 0000000000" className="control" />
              </label>
              <FormFooter feedback={rtFeedback} label="Salvar RT" />
            </form>
          </section>

          <section className="panel flex flex-col">
            <PanelHead icone={ImageIcon} titulo="Logo no memorial" descricao="Aparece no cabeçalho do PDF." />
            <div className="flex flex-wrap items-center gap-5 p-5">
              <div className="flex h-20 w-52 items-center justify-center rounded-lg border border-dashed border-line-strong bg-canvas p-2 text-xs text-ink-3">
                {logoStatus?.has_logo ? (
                  <Image
                    src={`/api/v1/profile/logo?t=${logoStatus.updated_at ?? 0}`}
                    alt="Logo da empresa"
                    width={192}
                    height={64}
                    unoptimized
                    className="h-16 w-auto max-w-48 object-contain"
                  />
                ) : (
                  "Nenhuma logo cadastrada"
                )}
              </div>
              <div>
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} className="hidden" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="btn">
                    <Upload size={16} aria-hidden="true" />
                    {logoStatus?.has_logo ? "Trocar logo" : "Enviar logo"}
                  </button>
                  {logoStatus?.has_logo && (
                    <button type="button" onClick={removeLogo} className="btn text-danger">
                      <Trash2 size={16} aria-hidden="true" />
                      Remover
                    </button>
                  )}
                </div>
                <p role="status" className="mt-2 text-xs text-ink-3">
                  {logoFeedback || "PNG, JPEG ou WebP, até 2 MB."}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
