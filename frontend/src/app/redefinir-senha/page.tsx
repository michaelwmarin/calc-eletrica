"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { AuthCard } from "@/components/AuthCard";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const [token] = useState(() => searchParams.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  // Tira o token da barra de endereço e do histórico do navegador.
  useEffect(() => {
    if (token) window.history.replaceState(null, "", "/redefinir-senha");
  }, [token]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (password !== confirmation) {
      setErro("As senhas não conferem.");
      return;
    }
    setLoading(true);
    try {
      await apiFetch("/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password: password }),
      });
      setDone(true);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível redefinir a senha.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="mt-4 space-y-4">
        <p role="status" className="text-[13px] text-ink-2">
          Senha redefinida. Entre com a nova senha.
        </p>
        <Link href="/login" className="btn btn-primary w-full">
          Entrar
        </Link>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="mt-4 space-y-4">
        <p role="alert" className="notice notice-error">
          Link incompleto. Abra novamente o link recebido ou solicite outro.
        </p>
        <Link href="/esqueci-senha" className="btn w-full">
          Solicitar novo link
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="nova-senha" className="field">
            Nova senha
          </label>
          <button type="button" onClick={() => setShowPassword((prev) => !prev)} className="link text-xs">
            {showPassword ? "Ocultar" : "Mostrar"}
          </button>
        </div>
        <input
          id="nova-senha"
          type={showPassword ? "text" : "password"}
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="control"
        />
        <p className="mt-1 text-xs text-ink-3">Mínimo de 8 caracteres.</p>
      </div>

      <label className="field">
        Confirmar nova senha
        <input
          type={showPassword ? "text" : "password"}
          required
          maxLength={128}
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          className="control"
        />
      </label>

      {erro && (
        <p role="alert" className="notice notice-error">
          {erro}
        </p>
      )}

      <button type="submit" disabled={loading} className="btn btn-primary w-full">
        {loading ? "Aguarde..." : "Redefinir senha"}
      </button>
      <Link href="/esqueci-senha" className="link inline-block text-xs">
        Solicitar novo link
      </Link>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Redefinir senha">
      <Suspense fallback={<p className="mt-4 text-sm text-ink-3">Carregando...</p>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthCard>
  );
}
