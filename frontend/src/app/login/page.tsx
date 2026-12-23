"use client";

import { FormEvent, Suspense, useLayoutEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import type { TwoFactorMethod } from "@/lib/capabilities";
import { AuthCard } from "@/components/AuthCard";
import { Brand } from "@/components/Brand";
import { CodeField } from "@/components/CodeField";

interface Challenge {
  requires_2fa: true;
  challenge_token: string;
  method: TwoFactorMethod;
}

type LoginResult = Challenge | { requires_2fa?: undefined };

const CODE_HINT: Record<TwoFactorMethod, string> = {
  totp: "Abra o aplicativo autenticador e digite o código do CalcElétrica.",
  email: "Digite o código enviado para o seu e-mail. Ele vale por 5 minutos.",
  webhook_api: "Digite o código que você recebeu. Ele vale por 5 minutos.",
};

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
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState("");

  // O Next.js oculta a página ao navegar, sem desmontá-la: a senha e o código não podem ficar na memória.
  useLayoutEffect(() => {
    return () => {
      setPassword("");
      setShowPassword(false);
      setCode("");
      setChallenge(null);
    };
  }, []);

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
      const result = await apiFetch<LoginResult>("/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: emailClean, password }),
      });
      if (result.requires_2fa) {
        setCode("");
        setChallenge(result);
        return;
      }
      router.push("/dashboard");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (!challenge) return;
    setErro("");
    setLoading(true);
    try {
      await apiFetch("/v1/auth/verify-2fa", {
        method: "POST",
        body: JSON.stringify({ challenge_token: challenge.challenge_token, code }),
      });
      router.push("/dashboard");
    } catch (err) {
      setCode("");
      setErro(err instanceof Error ? err.message : "Não foi possível verificar o código.");
    } finally {
      setLoading(false);
    }
  }

  if (challenge) {
    return (
      <AuthCard title="Verificação em duas etapas" footer={false}>
        <form onSubmit={handleVerify} className="mt-4 space-y-3.5">
          <p className="text-[13px] text-ink-2">{CODE_HINT[challenge.method]}</p>
          <CodeField value={code} onChange={setCode} autoFocus />

          {erro && (
            <p role="alert" className="notice notice-error">
              {erro}
            </p>
          )}

          <button type="submit" disabled={loading} className="btn btn-primary w-full">
            {loading ? "Aguarde..." : "Verificar"}
          </button>
          <button
            type="button"
            onClick={() => {
              setErro("");
              setChallenge(null);
            }}
            className="link text-xs"
          >
            Entrar novamente
          </button>
        </form>
      </AuthCard>
    );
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
              {isRegister ? (
                <p className="mt-1 text-xs text-ink-3">Mínimo de 8 caracteres.</p>
              ) : (
                <Link href="/esqueci-senha" className="link mt-1.5 inline-block text-xs">
                  Esqueci minha senha
                </Link>
              )}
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
