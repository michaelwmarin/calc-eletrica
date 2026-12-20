"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");

  const [isRegister, setIsRegister] = useState(modeParam === "register");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setIsRegister(modeParam === "register");
    setErro("");
  }, [modeParam]);

  function handleToggleMode() {
    const next = !isRegister;
    setIsRegister(next);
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
      setErro(err instanceof Error ? err.message : "Erro ao autenticar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-blue-400"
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
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Voltar ao início
          </Link>
          <span className="rounded-full border border-slate-800 bg-slate-900/95 px-2.5 py-0.5 text-[10.5px] font-medium text-slate-400">
            NBR 5410
          </span>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-7 shadow-lg shadow-black/25">
          <div className="flex items-center gap-3 border-b border-slate-800/80 pb-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-400">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-white">CalcElétrica</p>
              <p className="text-[11px] text-slate-400">
                Dimensionamento elétrico e quadros DIN
              </p>
            </div>
          </div>

          <div className="mt-5">
            <h1 className="text-xl font-bold tracking-tight text-white">
              {isRegister ? "Criar conta" : "Entrar no sistema"}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {isRegister
                ? "Preencha seus dados para salvar obras, listas e diagramas."
                : "Acesse seus quadros, circuitos e listas de materiais."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {isRegister && (
              <label className="block text-xs text-slate-400">
                Nome completo
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
                  placeholder="ex: Carlos Silva"
                />
              </label>
            )}

            <label className="block text-xs text-slate-400">
              E-mail
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
                placeholder="eletricista@email.com"
              />
            </label>

            <label className="block text-xs text-slate-400">
              Senha
              <div className="relative mt-1">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={isRegister ? 8 : undefined}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950/80 pl-3 pr-10 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-blue-500 focus:outline-none"
                  placeholder={isRegister ? "Mínimo 8 caracteres" : "Sua senha"}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-500 transition hover:text-slate-300"
                >
                  {showPassword ? (
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>

            {erro && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                <svg
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{erro}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? "Autenticando..."
                : isRegister
                  ? "Criar conta e entrar"
                  : "Entrar"}
            </button>
          </form>

          <div className="mt-5 border-t border-slate-800/80 pt-4 text-center">
            <button
              type="button"
              onClick={handleToggleMode}
              className="text-xs font-medium text-slate-400 transition hover:text-blue-400"
            >
              {isRegister
                ? "Já tem conta? Faça login"
                : "Não tem conta? Cadastre-se gratuitamente"}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-xs text-slate-400">
          Carregando...
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
