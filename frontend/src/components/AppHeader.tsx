"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Brand } from "@/components/Brand";

type Secao = "obras" | "diagramas" | "conta" | "configuracoes";

const NAV: { id: Secao; href: string; label: string }[] = [
  { id: "obras", href: "/dashboard", label: "Obras" },
  { id: "diagramas", href: "/diagramas", label: "Diagramas" },
  { id: "conta", href: "/perfil", label: "Minha conta" },
];

const ADMIN_NAV = { id: "configuracoes" as Secao, href: "/admin/configuracoes", label: "Configurações" };

// Uma consulta por carregamento, para as páginas que não buscam o usuário. Só controla o menu: quem barra é a API.
let adminLookup: Promise<boolean> | null = null;

function lookupAdmin(): Promise<boolean> {
  adminLookup ??= apiFetch<{ is_admin: boolean }>("/v1/auth/me").then(
    (me) => me.is_admin,
    () => {
      adminLookup = null;
      return false;
    }
  );
  return adminLookup;
}

export function AppHeader({ active, userName, isAdmin }: { active: Secao; userName?: string; isAdmin?: boolean }) {
  const router = useRouter();
  const [saindo, setSaindo] = useState(false);
  const [lookedUp, setLookedUp] = useState(false);

  useEffect(() => {
    if (isAdmin !== undefined) return;
    let mounted = true;
    lookupAdmin().then((value) => mounted && setLookedUp(value));
    return () => {
      mounted = false;
    };
  }, [isAdmin]);

  const nav = (isAdmin ?? lookedUp) ? [...NAV, ADMIN_NAV] : NAV;

  async function handleLogout() {
    setSaindo(true);
    try {
      await apiFetch("/v1/auth/logout", { method: "POST" });
    } finally {
      adminLookup = null;
      router.push("/login");
    }
  }

  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-white">
      <div className="mx-auto flex min-h-14 max-w-[1400px] flex-wrap items-center gap-x-6 px-4 sm:px-6">
        <Link href="/dashboard" className="py-3">
          <Brand />
        </Link>
        <nav className="order-last flex w-full gap-5 text-[13px] sm:order-none sm:w-auto">
          {nav.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.id === active ? "page" : undefined}
              className={
                "border-b-2 py-4 " +
                (item.id === active ? "border-accent font-medium" : "border-transparent text-ink-2 hover:text-ink")
              }
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {userName && (
          <div className="ml-auto flex min-w-0 items-center gap-4 text-[13px]">
            <span className="hidden max-w-56 truncate text-ink-2 sm:inline">{userName}</span>
            <button type="button" onClick={handleLogout} disabled={saindo} className="btn btn-sm">
              <LogOut size={14} aria-hidden="true" />
              {saindo ? "Saindo..." : "Sair"}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
