"use client";

import Link from "next/link";
import { safeHttpUrl, useCapabilities } from "@/lib/capabilities";

const LINK = "text-ink-2 hover:text-ink hover:underline";

/** Rodapé de todas as telas. O que não estiver configurado no servidor não aparece. */
export function SiteFooter() {
  const legal = useCapabilities()?.legal;
  const operator = [legal?.operator_name, legal?.document].filter(Boolean).join(" · ");
  const contactUrl = safeHttpUrl(legal?.contact_url);

  return (
    <footer className="no-print border-t border-line bg-white">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4 text-xs text-ink-3 sm:px-6">
        <span>CalcElétrica</span>
        <nav aria-label="Informações legais" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/diagramas" className={LINK}>
            Diagramas de ligação
          </Link>
          <Link href="/privacidade" className={LINK}>
            Privacidade
          </Link>
          <Link href="/termos" className={LINK}>
            Termos e cookies
          </Link>
        </nav>
        {operator && <span className="min-w-0 wrap-anywhere">{operator}</span>}
        {legal?.contact_email && (
          <a href={`mailto:${legal.contact_email}`} className={`min-w-0 wrap-anywhere ${LINK}`}>
            {legal.contact_email}
          </a>
        )}
        {contactUrl && (
          <a href={contactUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
            Canal de contato
          </a>
        )}
      </div>
    </footer>
  );
}
