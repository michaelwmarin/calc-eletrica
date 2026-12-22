"use client";

import { Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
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
    <main className="min-h-screen">
      <div className="no-print">
        <AppHeader active="diagramas" />
      </div>

      <section className="no-print mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Diagramas de ligação</h1>
          <p className="mt-0.5 text-[13px] text-ink-3">
            Esquemas de referência conforme NBR 5410. Não substituem o projeto nem a ART/TRT.
          </p>
        </div>

        <div className="panel">
          <div className="flex flex-wrap items-end justify-between gap-3 p-4">
            <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-[16rem_18rem]">
              <label className="field">
                Categoria
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as "all" | DiagramCategory)}
                  className="control"
                >
                  {DIAGRAM_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Busca
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ex.: DR tetrapolar"
                  className="control"
                />
              </label>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs tabular-nums text-ink-3">
                {filteredDiagrams.length} de {WIRING_DIAGRAMS.length}
              </span>
              <div className="segmented">
                <button type="button" aria-pressed={viewMode === "realistic"} onClick={() => setViewMode("realistic")}>
                  Montagem
                </button>
                <button type="button" aria-pressed={viewMode === "schematic"} onClick={() => setViewMode("schematic")}>
                  Esquemático
                </button>
              </div>
            </div>
          </div>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-ink-2">
            {DIAGRAM_LEGEND.map((item) => (
              <div key={item.code} className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0" style={{ backgroundColor: item.color }} />
                <dt className="font-semibold text-ink">{item.code}</dt>
                <dd>{item.label}</dd>
              </div>
            ))}
          </dl>
        </div>

        {filteredDiagrams.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {filteredDiagrams.map((diagram) => (
              <article key={diagram.id} className="panel flex flex-col">
                <div className="panel-head">
                  <h2 className="panel-title">{diagram.title}</h2>
                  <span className="text-xs tabular-nums text-ink-3">{diagram.code}</span>
                </div>
                <div className="flex-1 space-y-3 p-4">
                  <p className="text-[13px] text-ink-2">{diagram.summary}</p>
                  <MultifilarSvg variant={diagram.svgVariant} realistic={viewMode === "realistic"} title={diagram.title} />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5">
                  <span className="text-xs text-ink-3">
                    {diagram.categoryLabel}, {diagram.system.toLowerCase()}
                  </span>
                  <button type="button" onClick={() => setActiveDiagram(diagram)} className="btn btn-sm">
                    Abrir ficha
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="panel p-4 text-[13px] text-ink-3">Nenhum diagrama encontrado.</p>
        )}
      </section>

      {activeDiagram && (
        <div
          className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-graphite/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeDiagram.title}
        >
          <div className="print-modal panel shadow-xl max-h-[90vh] w-full max-w-3xl overflow-y-auto">
            <div className="panel-head">
              <div>
                <h2 className="text-base font-semibold">{activeDiagram.title}</h2>
                <p className="mt-0.5 text-xs tabular-nums text-ink-3">
                  Ficha {activeDiagram.code}, {activeDiagram.categoryLabel}, {activeDiagram.system.toLowerCase()}
                </p>
              </div>
              <div className="no-print flex shrink-0 gap-2">
                <button type="button" onClick={() => window.print()} className="btn">
                  <Printer size={16} aria-hidden="true" />
                  Imprimir
                </button>
                <button type="button" onClick={() => setActiveDiagram(null)} className="btn">
                  Fechar
                </button>
              </div>
            </div>

            <div className="space-y-4 p-4 text-[13px]">
              <MultifilarSvg variant={activeDiagram.svgVariant} realistic={viewMode === "realistic"} title={activeDiagram.title} />

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <h3 className="font-semibold">Aplicação</h3>
                  <p className="mt-1 text-ink-2">{activeDiagram.whenToUse}</p>
                </div>
                <div>
                  <h3 className="font-semibold">Funcionamento</h3>
                  <p className="mt-1 text-ink-2">{activeDiagram.howItWorks}</p>
                </div>
              </div>

              <div>
                <h3 className="font-semibold">Conferência antes de energizar</h3>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-ink-2">
                  {activeDiagram.checklist.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
              <p className="border-t border-line pt-3 text-xs text-ink-3">
                Esquema de referência. Aplicação sujeita a projeto e ART/TRT.
              </p>
            </div>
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
            color: #1c2329 !important;
            box-shadow: none !important;
          }
          .print-modal .no-print { display: none !important; }
          .print-modal h2, .print-modal h3, .print-modal p, .print-modal li { color: #1c2329 !important; }
          .print-modal svg { max-height: 115mm !important; width: auto !important; margin: 0 auto !important; display: block !important; }
        }
      `}</style>
    </main>
  );
}