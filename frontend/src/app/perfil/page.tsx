"use client";

import Link from "next/link";
import Image from "next/image";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { apiFetch, apiUpload } from "@/lib/api";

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

function AccountIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 21a8 8 0 0 0-16 0" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function PasswordIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="10" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function IdentityIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8" cy="10" r="2" />
      <path d="M5 17c.8-2 2-3 3-3s2.2 1 3 3M14 9h4M14 13h4" />
    </svg>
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
        if (active) setAccountFeedback(error instanceof Error ? error.message : "Não foi possível carregar o perfil.");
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
      setAccountFeedback("Dados da conta atualizados.");
    } catch (error) {
      setAccountFeedback(error instanceof Error ? error.message : "Erro ao atualizar dados.");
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
      setPasswordFeedback("A confirmação da nova senha não coincide.");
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
      setPasswordFeedback("Senha alterada com sucesso.");
    } catch (error) {
      setPasswordFeedback(error instanceof Error ? error.message : "Erro ao alterar senha.");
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
      setRtFeedback("Dados técnicos atualizados.");
    } catch (error) {
      setRtFeedback(error instanceof Error ? error.message : "Erro ao atualizar dados técnicos.");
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
      setLogoFeedback("Logo enviada com sucesso.");
    } catch (error) {
      setLogoFeedback(error instanceof Error ? error.message : "Erro ao enviar logo.");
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
      setLogoFeedback(error instanceof Error ? error.message : "Erro ao remover logo.");
    }
  }

  if (loading) {
    return <main className="min-h-screen bg-slate-950 text-slate-100"><div className="mx-auto max-w-5xl px-4 py-10 text-sm text-slate-400">Carregando perfil...</div></main>;
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-sky-400">Configurações</p>
            <h1 className="text-xl font-semibold text-white">Minha Conta</h1>
          </div>
          <Link href="/dashboard" className="inline-flex h-[38px] items-center rounded-lg border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-100 hover:bg-slate-700">
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-5">
          <div className="mb-4 flex items-center gap-2 text-sky-300"><AccountIcon /><h2 className="font-semibold">Dados da Conta</h2></div>
          <form onSubmit={saveName} className="grid gap-4 md:grid-cols-2">
            <label className="text-xs text-slate-400">Nome<input value={nome} onChange={(event) => setNome(event.target.value)} minLength={2} maxLength={120} className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></label>
            <label className="text-xs text-slate-400">E-mail<input value={user?.email ?? ""} readOnly className="mt-1 h-[38px] w-full rounded-lg border border-slate-800 bg-slate-900 px-3 text-sm text-slate-400" /></label>
            <div className="md:col-span-2 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-400">{accountFeedback}</p>
              <button type="submit" className="h-[38px] rounded-lg bg-sky-500 px-4 text-sm font-semibold text-slate-950 hover:bg-sky-400">Salvar dados</button>
            </div>
          </form>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-5">
          <div className="mb-4 flex items-center gap-2 text-sky-300"><PasswordIcon /><h2 className="font-semibold">Alterar Senha</h2></div>
          <form onSubmit={savePassword} className="grid gap-4 md:grid-cols-3">
            <label className="text-xs text-slate-400">Senha atual<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} maxLength={128} className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></label>
            <label className="text-xs text-slate-400">Nova senha<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} maxLength={128} className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></label>
            <label className="text-xs text-slate-400">Confirmar nova senha<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} maxLength={128} className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></label>
            <div className="md:col-span-3 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-400">{passwordFeedback}</p>
              <button type="submit" className="h-[38px] rounded-lg bg-sky-500 px-4 text-sm font-semibold text-slate-950 hover:bg-sky-400">Alterar senha</button>
            </div>
          </form>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-5">
          <div className="mb-4 flex items-center gap-2 text-sky-300"><IdentityIcon /><h2 className="font-semibold">Responsável Técnico e Identidade Visual</h2></div>
          <form onSubmit={saveIdentity} className="grid gap-4 md:grid-cols-2">
            <label className="text-xs text-slate-400">RT - Nome<input value={rtNome} onChange={(event) => setRtNome(event.target.value)} maxLength={120} className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></label>
            <label className="text-xs text-slate-400">RT - Registro<input value={rtRegistro} onChange={(event) => setRtRegistro(event.target.value)} maxLength={60} className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></label>
            <div className="md:col-span-2 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-400">{rtFeedback}</p>
              <button type="submit" className="h-[38px] rounded-lg bg-sky-500 px-4 text-sm font-semibold text-slate-950 hover:bg-sky-400">Salvar dados técnicos</button>
            </div>
          </form>

          <div className="mt-5 border-t border-slate-800 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              {logoStatus?.has_logo && (
                <Image src="/api/v1/profile/logo" alt="Logo da empresa" width={192} height={64} unoptimized className="h-16 max-w-48 rounded border border-slate-700 bg-white object-contain p-1" />
              )}
              <div className="text-xs text-slate-400">
                <p>{logoStatus?.has_logo ? "Logo cadastrada" : "Nenhuma logo cadastrada"}</p>
                <p>{logoFeedback}</p>
              </div>
              <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} className="hidden" />
              <button type="button" onClick={() => fileInputRef.current?.click()} className="h-[38px] rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 hover:bg-slate-700">Selecionar logo</button>
              {logoStatus?.has_logo && <button type="button" onClick={removeLogo} className="h-[38px] rounded-lg border border-red-500/40 px-3 text-sm text-red-300 hover:bg-red-500/10">Remover logo</button>}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
