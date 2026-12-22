"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { Brand } from "@/components/Brand";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");

  const isRegister = modeParam === "register";
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  function handleToggleMode() {
    const next = !isRegister;
    setErro("");
    router.replace(next ? "/login?mode=register" : "/login", { scroll: false });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setLoading(true);
    try {
      const emailClean = email.trim();
      if (isRegister) {
        await apiFetch("/v1/auth/register", {
          method: "POST",
          body: JSON.stringify({ nome: nome.trim(), email: emailClean, password }),
        });
      }
      await apiFetch("/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: emailClean, password }),
      });
      router.push("/dashboard");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-12 sm:py-20">
      <div className="w-full max-w-sm">
        <Link href="/" className="inline-block">
          <Brand />
        </Link>

        <div className="panel mt-6 p-6">
          <h1 className="text-xl font-semibold tracking-tight">{isRegister ? "Criar conta" : "Entrar"}</h1>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {isRegister && (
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
            )}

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

            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="senha" className="field">
                  Senha
                </label>
                <button type="button" onClick={() => setShowPassword((prev) => !prev)} className="link text-xs">
                  {showPassword ? "Ocultar" : "Mostrar"}
                </button>
              </div>
              <input
                id="senha"
                type={showPassword ? "text" : "password"}
                required
                minLength={isRegister ? 8 : undefined}
                maxLength={128}
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="control"
              />
              {isRegister && <p className="mt-1 text-xs text-ink-3">Mínimo de 8 caracteres.</p>}
            </div>

            {erro && (
              <p role="alert" className="notice notice-error">
                {erro}
              </p>
            )}

            <button type="submit" disabled={loading} className="btn btn-primary w-full">
              {loading ? "Aguarde..." : isRegister ? "Criar conta" : "Entrar"}
            </button>
          </form>
        </div>

        <p className="mt-4 text-[13px] text-ink-2">
          {isRegister ? "Já tem conta?" : "Ainda não tem conta?"}{" "}
          <button type="button" onClick={handleToggleMode} className="link">
            {isRegister ? "Entrar" : "Criar conta"}
          </button>
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="p-10 text-center text-sm text-ink-3">Carregando...</main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
