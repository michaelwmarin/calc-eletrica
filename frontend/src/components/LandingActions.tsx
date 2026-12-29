"use client";

import Link from "next/link";
import { ArrowRight, FolderOpen } from "lucide-react";
import { useCapabilities } from "@/lib/capabilities";

export function LandingActions() {
  const canRegister = useCapabilities()?.public_registration_enabled ?? false;

  return (
    <div className="mt-7 flex flex-wrap gap-3">
      {canRegister && (
        <Link href="/cadastro" className="btn btn-primary btn-lg">
          Criar conta
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}
      <Link href="/dashboard" className={canRegister ? "btn btn-lg" : "btn btn-primary btn-lg"}>
        <FolderOpen size={16} aria-hidden="true" />
        Abrir minhas obras
      </Link>
    </div>
  );
}
