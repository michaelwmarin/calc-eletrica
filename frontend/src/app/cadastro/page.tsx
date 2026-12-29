"use client";

import { FormEvent, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useCapabilities } from "@/lib/capabilities";
import { AuthCard } from "@/components/AuthCard";
import { PasswordField } from "@/components/PasswordField";

function RegisterForm() {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  // O Next.js oculta a página ao navegar, sem desmontá-la: a senha não pode ficar na memória.
  useLayoutEffect(() => {
    return () => setPassword("");
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setLoading(true);
    const credentials = { email: email.trim(), password };
    try {
      await apiFetch("/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({ nome: nome.trim(), ...credentials, accepted_terms: acceptedTerms }),
      });
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível criar a conta.");
      setLoading(false);
      return;
    }
    try {
      await apiFetch("/v1/auth/login", { method: "POST", body: JSON.stringify(credentials) });
      router.push("/dashboard");
    } catch {
      // A conta já existe: repetir o cadastro daria "E-mail já cadastrado"
      router.push("/login");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
      <label className="field">
        Nome completo
        <input
          type="text"
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          className="control"
        />
      </label>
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
      <PasswordField label="Senha" value={password} onChange={setPassword} isNew />
      <label className="flex items-start gap-2 text-[13px]">
        <input
          type="checkbox"
          required
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        {/* Em outra aba, para não perder o que foi digitado */}
        <span>
          Li e concordo com os{" "}
          <Link href="/termos" target="_blank" className="link">
            Termos de Uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" target="_blank" className="link">
            Política de Privacidade
          </Link>
          .
        </span>
      </label>

      {erro && (
        <p role="alert" className="notice notice-error">
          {erro}
        </p>
      )}

      <button type="submit" disabled={loading} className="btn btn-primary w-full">
        {loading ? "Aguarde..." : "Criar conta"}
      </button>
    </form>
  );
}

export default function RegisterPage() {
  const capabilities = useCapabilities();

  return (
    <AuthCard
      title="Criar conta"
      footer={
        <>
          Já tem conta?{" "}
          <Link href="/login" className="link">
            Entrar
          </Link>
        </>
      }
    >
      {capabilities === undefined ? (
        <p className="mt-4 text-sm text-ink-3">Carregando...</p>
      ) : capabilities === null ? (
        <p role="alert" className="notice notice-error mt-4">
          Não foi possível consultar o servidor. Tente novamente em instantes.
        </p>
      ) : capabilities.public_registration_enabled ? (
        <RegisterForm />
      ) : (
        <p className="notice mt-4">O cadastro público está desativado. Solicite acesso ao administrador.</p>
      )}
    </AuthCard>
  );
}
