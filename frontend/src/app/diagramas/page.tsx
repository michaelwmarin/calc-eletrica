"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MultifilarSvg } from "@/components/diagrams/MultifilarSvg";
import {
  DIAGRAM_CATEGORIES,
  DIAGRAM_LEGEND,
  WIRING_DIAGRAMS,
  type DiagramCategory,
  type WiringDiagram,
} from "@/data/diagrams";

export default function DiagramasPage() {
  const [selectedCategory, setSelectedCategory] = useState<"all" | DiagramCategory>("all");
  const [search, setSearch] = useState("");
  const [activeDiagram, setActiveDiagram] = useState<WiringDiagram | null>(null);
  const [viewMode, setViewMode] = useState<"realistic" | "schematic">("realistic");

  const filteredDiagrams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WIRING_DIAGRAMS.filter((item) => {
      const matchesCat = selectedCategory === "all" || item.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.code.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, search]);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="no-print border-b border-slate-800 bg-slate-900/95">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs uppercase tracking-wider text-sky-400">Consulta rápida em obra</p>
            <h1 className="text-xl font-semibold text-white">Esquemas e Diagramas de Quadros</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard"
              className="inline-flex h-[38px] items-center rounded-lg border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-100 hover:bg-slate-700"
            >
              Voltar ao painel
            </Link>
          </div>
        </div>
      </header>

      <section className="no-print mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-100/90">
          Esquemas de apoio técnico com referência à ABNT NBR 5410. Não substituem ART/TRT nem conferência por profissional habilitado.
        </div>
        {/* Filtros e pesquisa */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/95 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            {DIAGRAM_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`h-[38px] rounded-lg px-3.5 text-sm font-medium transition ${
                    active
                      ? "bg-sky-500 text-slate-950"
                      : "border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por DR, DPS, 01/30..."
            className="h-[38px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 placeholder:text-slate-500 md:w-64"
          />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/95 px-3 py-2">
          <p className="text-xs text-slate-400">
            {filteredDiagrams.length} de 30 esquemas
            {selectedCategory !== "all" ? " na categoria selecionada" : ""}
          </p>
          <div className="no-print flex items-center gap-2">
            {search.trim() && <p className="hidden text-xs text-sky-300 sm:block">Filtro: {search.trim()}</p>}
            <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
              <button type="button" onClick={() => setViewMode("realistic")} className={`h-[38px] rounded-md px-3 text-xs ${viewMode==="realistic"?"bg-sky-500 text-slate-950":"text-slate-300"}`}>Vista Realista (QDC)</button>
              <button type="button" onClick={() => setViewMode("schematic")} className={`h-[38px] rounded-md px-3 text-xs ${viewMode==="schematic"?"bg-sky-500 text-slate-950":"text-slate-300"}`}>Esquemático</button>
            </div>
          </div>
        </div>

        {/* Legenda de símbolos */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-200">Legenda de condutores e dispositivos</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {DIAGRAM_LEGEND.map((item) => (
              <div
                key={item.code}
                className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
              >
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-mono font-semibold text-white">{item.code}</span>
                <span className="text-slate-300">{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Grade de esquemas */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredDiagrams.map((diagram) => (
            <article
              key={diagram.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/95 p-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="rounded bg-slate-800 px-2 py-1 font-mono text-sky-300">
                    {diagram.code} · {diagram.categoryLabel}
                  </span>
                  <span className="text-slate-400">{diagram.system}</span>
                </div>
                <h3 className="text-base font-semibold text-white">{diagram.title}</h3>
                <p className="text-sm text-slate-300">{diagram.summary}</p>
                <MultifilarSvg variant={diagram.svgVariant} realistic={viewMode==="realistic"} title={diagram.title} />
                <div className="flex flex-wrap gap-1.5">
                  {diagram.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveDiagram(diagram)}
                  className="inline-flex h-[38px] items-center rounded-lg bg-sky-500 px-4 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Abrir ficha técnica
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Modal de inspeção */}
      {activeDiagram && (
        <div
          className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeDiagram.title}
        >
          <div className="print-modal max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 space-y-4 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-sky-400">
                  {activeDiagram.code} · {activeDiagram.categoryLabel} · {activeDiagram.system}
                </p>
                <h2 className="text-xl font-semibold text-white">{activeDiagram.title}</h2>
              </div>
              <div className="no-print flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-[38px] items-center rounded-lg bg-sky-500 px-3 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Imprimir ficha
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDiagram(null)}
                  className="inline-flex h-[38px] items-center rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100 hover:bg-slate-700"
                >
                  Fechar
                </button>
              </div>
            </div>

            <MultifilarSvg variant={activeDiagram.svgVariant} realistic={viewMode==="realistic"} title={activeDiagram.title} />

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
                <h3 className="text-sm font-semibold text-sky-300">Quando usar</h3>
                <p className="mt-1 text-sm text-slate-300">{activeDiagram.whenToUse}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
                <h3 className="text-sm font-semibold text-sky-300">Como funciona</h3>
                <p className="mt-1 text-sm text-slate-300">{activeDiagram.howItWorks}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <h3 className="text-sm font-semibold text-amber-300">Conferência antes de energizar</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-200">
                {activeDiagram.checklist.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </div>
            <p className="border-t border-slate-800 pt-3 text-xs text-slate-400">
              Esquema de apoio técnico. Aplicação sujeita à ART/TRT e conferência por profissional habilitado.
            </p>
          </div>
        </div>
      )}
      <style jsx global>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          html, body { background: #ffffff !important; height: auto !important; overflow: visible !important; }
          main { background: #ffffff !important; }
          .no-print { display: none !important; }
          .print-modal-backdrop {
            position: static !important;
            display: block !important;
            background: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .print-modal {
            position: static !important;
            max-height: none !important;
            width: 100% !important;
            max-width: none !important;
            overflow: visible !important;
            border: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #0f172a !important;
            box-shadow: none !important;
          }
          .print-modal .no-print { display: none !important; }
          .print-modal h2, .print-modal h3, .print-modal p, .print-modal li { color: #0f172a !important; }
          .print-modal svg { max-height: 115mm !important; width: auto !important; margin: 0 auto !important; display: block !important; }
        }
      `}</style>
    </main>
  );
}