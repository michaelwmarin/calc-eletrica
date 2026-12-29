import type { ReactNode } from "react";

/** Seção de um texto legal. Sem título, só os parágrafos, como na abertura de um texto personalizado. */
export function LegalSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      {title && <h2 className="text-lg font-semibold tracking-tight wrap-anywhere">{title}</h2>}
      <div className="max-w-[70ch] space-y-2.5 text-sm leading-relaxed text-ink-2 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
