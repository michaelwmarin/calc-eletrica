"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { fetchCapabilities } from "@/lib/capabilities";
import { AuthCard } from "@/components/AuthCard";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    // Se a consulta falhar, mostra o formulário: a API recusa o pedido quando não há SMTP.
    fetchCapabilities().then(
      (result) => active && setSmtpConfigured(result.smtp_configured),
      () => active && setSmtpConfigured(true)
    );
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setLoading(true);
    try {
      const { message } = await apiFetch<{ message: string }>("/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setMensagem(message);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível enviar o pedido.");
    } finally {
      setLoading(false);
    }
  }

  if (smtpConfigured === null) {
    return (
      <AuthCard title="Esqueci minha senha">
        <p className="mt-4 text-sm text-ink-3">Carregando...</p>
      </AuthCard>
    );
  }

  if (!smtpConfigured) {
    return (
      <AuthCard title="Esqueci minha senha" footer={false}>
        <div className="mt-4 space-y-4">
          <p role="status" className="notice notice-warn">
            O envio de e-mail não está configurado. Entre em contato com o administrador para redefinir sua senha.
          </p>
          <Link href="/login" className="btn btn-primary w-full">
            Voltar ao login
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Esqueci minha senha">
      {mensagem ? (
        <div role="status" className="mt-4 space-y-2 text-[13px] text-ink-2">
          <p>{mensagem}</p>
          <p>Se não receber o e-mail, confira a caixa de spam ou fale com o administrador do sistema.</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <label className="field">
            E-mail
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="control"
            />
          </label>

          {erro && (
            <p role="alert" className="notice notice-error">
              {erro}
            </p>
          )}

          <button type="submit" disabled={loading} className="btn btn-primary w-full">
            {loading ? "Aguarde..." : "Enviar link de redefinição"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
