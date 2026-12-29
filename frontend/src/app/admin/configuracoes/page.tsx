"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { Mail, Save, Send, ShieldCheck, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { refreshCapabilities, type TwoFactorMethod } from "@/lib/capabilities";
import { AppHeader } from "@/components/AppHeader";
import { PanelHead } from "@/components/PanelHead";
import { type Feedback, FeedbackLine, failure } from "./feedback";
import { AuditSection } from "./AuditSection";
import { LegalSection } from "./LegalSection";
import { UsersSection } from "./UsersSection";

interface SystemSettings {
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_from: string;
  smtp_use_tls: boolean;
  app_public_url: string;
  twofa_enabled: boolean;
  twofa_provider: TwoFactorMethod;
  twofa_api_url: string;
  twofa_enforce_admin: boolean;
  has_smtp_password: boolean;
  has_twofa_api_token: boolean;
  smtp_source: "database" | "env" | null;
  /** null: sem escolha no painel, vale o arquivo .env */
  public_registration_enabled: boolean | null;
  public_registration_effective: boolean;
  public_registration_default: boolean;
}

const SAVED_SECRET = "••••••••";

function save(fields: object) {
  return apiFetch<SystemSettings>("/v1/admin/settings", { method: "PUT", body: JSON.stringify(fields) });
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-accent" />
      {children}
    </label>
  );
}

function SmtpSection({ settings, onSaved }: { settings: SystemSettings; onSaved: (value: SystemSettings) => void }) {
  const [host, setHost] = useState(settings.smtp_host);
  const [port, setPort] = useState(String(settings.smtp_port));
  const [user, setUser] = useState(settings.smtp_user);
  const [password, setPassword] = useState("");
  const [from, setFrom] = useState(settings.smtp_from);
  const [useTls, setUseTls] = useState(settings.smtp_use_tls);
  const [publicUrl, setPublicUrl] = useState(settings.app_public_url);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      onSaved(
        await save({
          smtp_host: host,
          smtp_port: Number(port),
          smtp_user: user,
          smtp_password: password,
          smtp_from: from,
          smtp_use_tls: useTls,
          app_public_url: publicUrl,
        })
      );
      setPassword("");
      setFeedback({ text: "Configurações de e-mail salvas." });
    } catch (error) {
      setFeedback(failure(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleTest() {
    setFeedback({ text: "Enviando..." });
    setBusy(true);
    try {
      const { message } = await apiFetch<{ message: string }>("/v1/admin/settings/test-smtp", { method: "POST" });
      setFeedback({ text: message });
    } catch (error) {
      setFeedback(failure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <PanelHead icone={Mail} titulo="E-mail (SMTP)" descricao="Usado na recuperação de senha e nos códigos por e-mail." />
      <form onSubmit={handleSave} className="grid gap-4 p-5 sm:grid-cols-6">
        {settings.smtp_source === "env" && (
          <p className="notice col-span-full">O SMTP do arquivo .env está em uso. Preencha o host abaixo para substituí-lo.</p>
        )}
        <label className="field sm:col-span-4">
          Host
          <input value={host} onChange={(e) => setHost(e.target.value)} maxLength={255} placeholder="smtp.exemplo.com.br" className="control" />
        </label>
        <label className="field sm:col-span-2">
          Porta
          <input required type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)} className="control" />
        </label>
        <label className="field sm:col-span-3">
          Usuário
          <input value={user} onChange={(e) => setUser(e.target.value)} maxLength={255} autoComplete="off" className="control" />
        </label>
        <label className="field sm:col-span-3">
          Senha
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={500}
            autoComplete="new-password"
            placeholder={settings.has_smtp_password ? SAVED_SECRET : ""}
            className="control"
          />
        </label>
        <label className="field sm:col-span-3">
          Remetente
          <input required={Boolean(host)} value={from} onChange={(e) => setFrom(e.target.value)} maxLength={255} placeholder="nao-responda@exemplo.com.br" className="control" />
        </label>
        <label className="field sm:col-span-3">
          Endereço público do sistema
          <input type="url" value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} maxLength={255} placeholder="https://calc.exemplo.com.br" className="control" />
        </label>
        {!publicUrl && (
          <p className="notice notice-warn col-span-full">
            Preencha o endereço público. Sem ele, um atacante pode forjar o endereço do link de redefinição de senha.
          </p>
        )}
        <div className="col-span-full">
          <Check checked={useTls} onChange={setUseTls}>
            Usar TLS
          </Check>
        </div>
        <div className="col-span-full flex flex-wrap items-center justify-end gap-3">
          <FeedbackLine feedback={feedback} />
          <button
            type="button"
            onClick={handleTest}
            disabled={busy || !settings.smtp_source}
            title="Usa as configurações já salvas"
            className="btn"
          >
            <Send size={16} aria-hidden="true" />
            Enviar e-mail de teste
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            <Save size={16} aria-hidden="true" />
            Salvar
          </button>
        </div>
      </form>
    </section>
  );
}

function TwoFactorSettings({ settings, onSaved }: { settings: SystemSettings; onSaved: (value: SystemSettings) => void }) {
  const [enabled, setEnabled] = useState(settings.twofa_enabled);
  const [provider, setProvider] = useState(settings.twofa_provider);
  const [apiUrl, setApiUrl] = useState(settings.twofa_api_url);
  const [apiToken, setApiToken] = useState("");
  const [enforceAdmin, setEnforceAdmin] = useState(settings.twofa_enforce_admin);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      onSaved(
        await save({
          twofa_enabled: enabled,
          twofa_provider: provider,
          twofa_enforce_admin: enforceAdmin,
          ...(provider === "webhook_api" && { twofa_api_url: apiUrl, twofa_api_token: apiToken }),
        })
      );
      setApiToken("");
      setFeedback({ text: "Configurações de 2FA salvas." });
    } catch (error) {
      setFeedback(failure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <PanelHead icone={ShieldCheck} titulo="Autenticação em 2 fatores (2FA)" descricao="Cada usuário ativa a verificação em Minha conta." />
      <form onSubmit={handleSave} className="space-y-4 p-5">
        <Check checked={enabled} onChange={setEnabled}>
          Ativar 2FA no sistema
        </Check>
        <label className="field">
          Provedor
          <select value={provider} onChange={(e) => setProvider(e.target.value as TwoFactorMethod)} className="control">
            <option value="totp">App Autenticador TOTP</option>
            <option value="email">E-mail</option>
            <option value="webhook_api">API Externa / Webhook</option>
          </select>
        </label>
        {provider === "totp" && settings.twofa_provider !== "totp" && (
          <p className="notice notice-warn">Quem ainda não cadastrou um aplicativo entrará só com a senha até ativá-lo em Minha conta.</p>
        )}
        {provider === "webhook_api" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">
              URL da API
              <input required type="url" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} maxLength={500} placeholder="https://api.exemplo.com.br/2fa" className="control" />
            </label>
            <label className="field">
              Token
              <input
                type="password"
                required={!settings.has_twofa_api_token}
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                maxLength={2000}
                autoComplete="new-password"
                placeholder={settings.has_twofa_api_token ? SAVED_SECRET : ""}
                className="control"
              />
            </label>
          </div>
        )}
        <Check checked={enforceAdmin} onChange={setEnforceAdmin}>
          Exigir 2FA dos administradores
        </Check>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <FeedbackLine feedback={feedback} />
          <button type="submit" disabled={busy} className="btn btn-primary">
            <Save size={16} aria-hidden="true" />
            Salvar
          </button>
        </div>
      </form>
    </section>
  );
}

function RegistrationSection({ settings, onSaved }: { settings: SystemSettings; onSaved: (value: SystemSettings) => void }) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);

  async function change(value: boolean | null) {
    setFeedback(null);
    setBusy(true);
    try {
      const saved = await save({ public_registration_enabled: value });
      onSaved(saved);
      refreshCapabilities();
      setFeedback({ text: saved.public_registration_effective ? "Cadastro público ativado." : "Cadastro público desativado." });
    } catch (error) {
      setFeedback(failure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <PanelHead icone={UserPlus} titulo="Cadastro público" descricao="Permite que qualquer visitante crie a própria conta." />
      <div className="space-y-4 p-5">
        <fieldset disabled={busy}>
          <Check checked={settings.public_registration_effective} onChange={change}>
            Permitir cadastro público
          </Check>
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <FeedbackLine feedback={feedback} />
          {settings.public_registration_enabled === null ? (
            <span className="text-xs text-ink-3">Valor definido no arquivo .env</span>
          ) : (
            <button type="button" disabled={busy} onClick={() => change(null)} className="btn btn-sm">
              Usar o valor do .env ({settings.public_registration_default ? "ativado" : "desativado"})
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

type Tab = "smtp" | "2fa" | "usuarios" | "legal" | "auditoria";

const TABS: { id: Tab; label: string }[] = [
  { id: "smtp", label: "E-mail (SMTP)" },
  { id: "2fa", label: "2FA" },
  { id: "usuarios", label: "Usuários" },
  { id: "legal", label: "Privacidade" },
  { id: "auditoria", label: "Auditoria" },
];

export default function AdminSettingsPage() {
  const [tab, setTab] = useState<Tab>("smtp");
  const [user, setUser] = useState<{ id: string; nome: string; is_admin: boolean } | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const me = await apiFetch<{ id: string; nome: string; is_admin: boolean }>("/v1/auth/me");
        if (!active) return;
        setUser(me);
        const loaded = await apiFetch<SystemSettings>("/v1/admin/settings");
        if (active) setSettings(loaded);
      } catch (error) {
        if (active) setErro(failure(error).text);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex-1">
      <AppHeader active="configuracoes" userName={user?.nome} isAdmin={user?.is_admin ?? false} />

      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Configurações</h1>

        {erro ? (
          <div className="mt-5 max-w-lg space-y-3">
            <p role="alert" className="notice notice-error">
              {erro}
            </p>
            <Link href={user ? "/perfil" : "/login"} className="btn">
              {user ? "Ir para Minha conta" : "Entrar"}
            </Link>
          </div>
        ) : settings && user ? (
          <>
            <div className="segmented mt-4 flex-wrap">
              {TABS.map((item) => (
                <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
            {/* Ocultas em vez de desmontadas: trocar de aba não descarta o que foi digitado. */}
            <div className="mt-4 max-w-3xl" hidden={tab !== "smtp"}>
              <SmtpSection settings={settings} onSaved={setSettings} />
            </div>
            <div className="mt-4 max-w-3xl" hidden={tab !== "2fa"}>
              <TwoFactorSettings settings={settings} onSaved={setSettings} />
            </div>
            <div className="mt-4 max-w-3xl" hidden={tab !== "legal"}>
              <LegalSection />
            </div>
            {tab === "auditoria" && (
              <div className="mt-4">
                <AuditSection />
              </div>
            )}
            {tab === "usuarios" && (
              <div className="mt-4 space-y-4">
                <RegistrationSection settings={settings} onSaved={setSettings} />
                <UsersSection currentUserId={user.id} />
              </div>
            )}
          </>
        ) : (
          <p className="mt-5 text-sm text-ink-3">Carregando...</p>
        )}
      </div>
    </main>
  );
}
