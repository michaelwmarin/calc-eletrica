"use client";

import { FormEvent, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { type TwoFactorMethod, useCapabilities } from "@/lib/capabilities";
import { AuthCard } from "@/components/AuthCard";
import { CodeField } from "@/components/CodeField";
import { PasswordField } from "@/components/PasswordField";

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

export default function LoginPage() {
  const router = useRouter();
  const capabilities = useCapabilities();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState("");

  // O Next.js oculta a página ao navegar, sem desmontá-la: a senha e o código não podem ficar na memória.
  useLayoutEffect(() => {
    return () => {
      setPassword("");
      setCode("");
      setChallenge(null);
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setLoading(true);
    try {
      const result = await apiFetch<LoginResult>("/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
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
    <AuthCard
      title="Entrar"
      footer={
        capabilities?.public_registration_enabled && (
          <>
            Ainda não tem conta?{" "}
            <Link href="/cadastro" className="link">
              Criar conta
            </Link>
          </>
        )
      }
    >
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
        <PasswordField label="Senha" value={password} onChange={setPassword}>
          <Link href="/esqueci-senha" className="link mt-1.5 inline-block text-xs">
            Esqueci minha senha
          </Link>
        </PasswordField>

        {erro && (
          <p role="alert" className="notice notice-error">
            {erro}
          </p>
        )}

        <button type="submit" disabled={loading} className="btn btn-primary w-full">
          {loading ? "Aguarde..." : "Entrar"}
        </button>
      </form>
    </AuthCard>
  );
}
