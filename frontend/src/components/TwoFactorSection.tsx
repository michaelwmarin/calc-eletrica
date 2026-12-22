"use client";

import Image from "next/image";
import { FormEvent, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { TwoFactorMethod } from "@/lib/capabilities";
import { CodeField } from "@/components/CodeField";
import { PanelHead } from "@/components/PanelHead";

interface Status {
  active: boolean;
  method: TwoFactorMethod;
  required: boolean;
}

interface Setup {
  method: TwoFactorMethod;
  secret?: string;
  qr_code?: string;
}

const DESCRICAO: Record<TwoFactorMethod, string> = {
  totp: "Código gerado por um aplicativo, como Google Authenticator ou Authy.",
  email: "Código enviado para o seu e-mail a cada acesso.",
  webhook_api: "Código enviado pelo serviço de mensagens do sistema a cada acesso.",
};

export function TwoFactorSection() {
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<Status>("/v1/profile/2fa")
      .then((result) => active && setStatus(result))
      .catch((error) => active && setFeedback(error instanceof Error ? error.message : "Não foi possível carregar."));
    return () => {
      active = false;
    };
  }, []);

  async function run(action: () => Promise<void>) {
    setFeedback("");
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  function start() {
    return run(async () => {
      setCode("");
      setSetup(await apiFetch<Setup>("/v1/profile/2fa/setup", { method: "POST" }));
    });
  }

  function confirm(event: FormEvent) {
    event.preventDefault();
    return run(async () => {
      await apiFetch("/v1/profile/2fa/confirm", { method: "POST", body: JSON.stringify({ code }) });
      setSetup(null);
      setStatus((prev) => prev && { ...prev, active: true });
      setFeedback("Verificação em duas etapas ativada.");
    });
  }

  function disable(event: FormEvent) {
    event.preventDefault();
    return run(async () => {
      await apiFetch("/v1/profile/2fa/disable", { method: "POST", body: JSON.stringify({ password }) });
      setPassword("");
      setDisabling(false);
      setStatus((prev) => prev && { ...prev, active: false });
      setFeedback("Verificação em duas etapas desativada.");
    });
  }

  return (
    <section className="panel flex flex-col">
      <PanelHead
        icone={ShieldCheck}
        titulo="Verificação em duas etapas"
        descricao={status ? DESCRICAO[status.method] : "Pede um código além da senha."}
      />
      <div className="space-y-4 p-5">
        {setup && (
          <form onSubmit={confirm} className="space-y-4">
            {setup.qr_code && setup.secret ? (
              <div className="flex flex-wrap items-center gap-5">
                <Image src={setup.qr_code} alt="QR Code para o aplicativo autenticador" width={176} height={176} unoptimized />
                <div className="min-w-48 flex-1 text-[13px] text-ink-2">
                  <p>Leia o QR Code no aplicativo e digite o código exibido.</p>
                  <p className="mt-2 text-xs text-ink-3">Ou cadastre esta chave manualmente:</p>
                  <p className="mt-1 font-mono text-xs break-all text-ink">{setup.secret}</p>
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-ink-2">Enviamos um código. Ele vale por 5 minutos.</p>
            )}
            <CodeField value={code} onChange={setCode} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSetup(null)} className="btn">
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn btn-primary">
                Confirmar
              </button>
            </div>
          </form>
        )}

        {disabling && (
          <form onSubmit={disable} className="space-y-4">
            <label className="field">
              Digite sua senha para desativar
              <input
                required
                type="password"
                autoComplete="current-password"
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="control"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDisabling(false)} className="btn">
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn btn-danger">
                Desativar
              </button>
            </div>
          </form>
        )}

        {status && !setup && !disabling && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className={status.active ? "badge badge-green" : "badge"}>{status.active ? "Ativa" : "Inativa"}</span>
            {!status.active ? (
              <button type="button" onClick={start} disabled={busy} className="btn btn-primary">
                Ativar
              </button>
            ) : status.required ? (
              <span className="text-xs text-ink-3">Obrigatória para administradores.</span>
            ) : (
              <button type="button" onClick={() => setDisabling(true)} className="btn">
                Desativar
              </button>
            )}
          </div>
        )}

        <p role="status" className="text-xs text-ink-2">
          {feedback}
        </p>
      </div>
    </section>
  );
}
