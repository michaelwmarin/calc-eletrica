import type { LucideIcon } from "lucide-react";

export function PanelHead({ icone: Icone, titulo, descricao }: { icone: LucideIcon; titulo: string; descricao: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-5 py-4">
      <span className="icon-box" aria-hidden="true">
        <Icone size={16} strokeWidth={1.75} />
      </span>
      <div>
        <h2 className="panel-title">{titulo}</h2>
        <p className="text-xs text-ink-3">{descricao}</p>
      </div>
    </div>
  );
}
