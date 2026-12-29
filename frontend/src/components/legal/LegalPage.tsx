"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { type LegalMetadata, safeHttpUrl } from "@/lib/capabilities";
import { Brand } from "@/components/Brand";
import { LegalSection } from "@/components/legal/LegalSection";
import { LegalTextRenderer } from "@/components/legal/LegalTextRenderer";
import { TechnicalFacts } from "@/components/legal/TechnicalFacts";

interface PublicLegal extends LegalMetadata {
  /** null: vale o texto padrão da página */
  terms_body: string | null;
  privacy_body: string | null;
}

const LegalContext = createContext<LegalMetadata | null>(null);

/** Página legal: abre sem conta. `children` é o texto padrão, usado quando o painel não tem um próprio. */
export function LegalPage({
  body,
  title,
  intro,
  children,
}: {
  body: "terms_body" | "privacy_body";
  title: string;
  intro: string;
  children: ReactNode;
}) {
  const [legal, setLegal] = useState<PublicLegal | null | undefined>();

  useEffect(() => {
    let active = true;
    apiFetch<PublicLegal>("/v1/legal").then(
      (loaded) => active && setLegal(loaded),
      () => active && setLegal(null)
    );
    return () => {
      active = false;
    };
  }, []);

  const custom = legal?.[body];

  return (
    <main className="flex-1">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <Brand />
          </Link>
          <Link href="/dashboard" className="btn btn-sm">
            Minhas obras
          </Link>
        </div>
      </header>

      <article className="panel mx-auto my-6 max-w-4xl space-y-7 p-5 max-sm:mx-4 sm:p-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 max-w-[70ch] text-sm text-ink-2">{intro}</p>
          {legal && <p className="mt-2 text-xs text-ink-3 wrap-anywhere">Versão vigente: {legal.version}</p>}
        </div>
        <LegalContext value={legal ?? null}>
          {legal === undefined ? (
            // Sem mostrar antes o texto padrão: ele pode não ser o que vale neste site
            <p role="status" className="text-sm text-ink-3">
              Carregando...
            </p>
          ) : custom ? (
            <>
              <LegalTextRenderer text={custom} />
              <LegalSection title="Responsável e contato">
                <LegalContact />
              </LegalSection>
              <TechnicalFacts />
            </>
          ) : (
            <>
              {legal === null && (
                <p role="alert" className="notice notice-warn">
                  Não foi possível confirmar se este site usa um texto próprio. Abaixo está o texto padrão do sistema.
                  Atualize a página para tentar de novo.
                </p>
              )}
              {children}
            </>
          )}
        </LegalContext>
      </article>
    </main>
  );
}

/** Responsável e contato lidos do servidor. Sem configuração, um texto neutro no lugar de campos vazios. */
export function LegalContact() {
  const legal = useContext(LegalContext);
  const url = safeHttpUrl(legal?.contact_url);
  return (
    <>
      {legal?.operator_name && (
        <p className="wrap-anywhere">
          Responsável por este site: <strong>{legal.operator_name}</strong>
          {legal.document && ` (${legal.document})`}.
        </p>
      )}
      {!legal?.operator_name && legal?.document && <p>Documento do responsável por este site: {legal.document}.</p>}
      {legal?.contact_email && (
        <p>
          Contato:{" "}
          <a href={`mailto:${legal.contact_email}`} className="link wrap-anywhere">
            {legal.contact_email}
          </a>
        </p>
      )}
      {url && (
        <p>
          Canal de contato:{" "}
          <a href={url} target="_blank" rel="noopener noreferrer" className="link wrap-anywhere">
            {url}
          </a>
        </p>
      )}
      {!legal?.contact_email && !url && <p>Para falar com o responsável, procure quem forneceu o acesso ou o endereço deste site.</p>}
    </>
  );
}
