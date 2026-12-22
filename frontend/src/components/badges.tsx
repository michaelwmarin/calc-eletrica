import { ShieldCheck } from "lucide-react";
import { FASE_COR } from "@/lib/format";

const TIPO: Record<string, { label: string; classe: string; titulo: string }> = {
  iluminacao: { label: "Ilum.", classe: "", titulo: "Iluminação" },
  tug: { label: "TUG", classe: "badge-blue", titulo: "Tomada de uso geral" },
  tue: { label: "TUE", classe: "badge-teal", titulo: "Tomada de uso específico" },
};

export function TipoBadge({ tipo }: { tipo: string }) {
  const t = TIPO[tipo] ?? { label: tipo, classe: "", titulo: tipo };
  return (
    <span className={`badge ${t.classe}`} title={t.titulo}>
      {t.label}
    </span>
  );
}

export function DrBadge({ ativo }: { ativo: boolean }) {
  return ativo ? (
    <span className="badge badge-green">
      <ShieldCheck size={12} aria-hidden="true" />
      Sim
    </span>
  ) : (
    <span className="badge badge-outline">Não</span>
  );
}

export function FasesBadge({ fases }: { fases: string[] }) {
  return (
    <span className="inline-flex gap-1">
      {fases.map((f) => (
        <span key={f} className="badge badge-outline">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: FASE_COR[f] }} />
          {f}
        </span>
      ))}
    </span>
  );
}
