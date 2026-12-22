import type { WiringDiagram } from "@/data/diagrams";

export type PhaseCount = 1 | 2 | 3;
export type DrPoles = "none" | "2P" | "4P" | "groups" | "individual";
export type DpsPoles = "none" | "1P" | "2P" | "2P+N" | "3P" | "3P+N";

export interface QdcCircuit {
  label: string;
  /** Fase de um circuito monopolar. Sem valor, as fases se alternam. */
  phase?: number;
  /** Polos do disjuntor. Com 2 ou 3, usa as primeiras fases. */
  poles?: 1 | 2 | 3;
  /** false em cargas ligadas só entre fases. */
  neutral?: boolean;
}

export interface QdcSpec {
  phases: PhaseCount;
  generalPoles: 1 | 2 | 3;
  generalRating: "63 A" | "50 A";
  dps: DpsPoles;
  dpsBackup: boolean;
  dr: DrPoles;
  comb: "none" | "mono" | "bi" | "tri";
  circuits: QdcCircuit[];
}

const base = (n: PhaseCount, extra: Partial<QdcSpec> = {}): QdcSpec => ({
  phases: n,
  generalPoles: n,
  generalRating: "63 A",
  dps: "none",
  dpsBackup: false,
  dr: "none",
  comb: "none",
  circuits: [
    { label: "C10 ILUM" },
    { label: "C16 TUG" },
    { label: "C20 TUE" },
  ],
  ...extra,
});

export const QDC_SPECS: Record<WiringDiagram["svgVariant"], QdcSpec> = {
  d01: base(1),
  d02: base(2, { generalPoles: 2, comb: "bi" }),
  d03: base(3, { generalPoles: 3, comb: "tri" }),
  d04: base(3, { generalPoles: 3, comb: "tri" }),
  d05: base(1),
  d06: base(1),
  d07: base(1, { comb: "mono" }),
  d08: base(2, { generalPoles: 2, comb: "bi" }),
  d09: base(3, { generalPoles: 3, comb: "tri" }),
  d10: base(2, { circuits: [{ label: "C10 ILUM" }, { label: "C16 TUG" }, { label: "C32 TUE" }] }),
  d11: base(1, { dr: "2P", circuits: [{ label: "C16 GRUPO A" }, { label: "C20 GRUPO B" }] }),
  d12: base(2, { generalPoles: 2, dr: "2P", circuits: [{ label: "C25 TUE 220 V", poles: 2, neutral: false }] }),
  d13: base(3, { generalPoles: 3, dr: "4P" }),
  d14: base(2, { generalPoles: 2, dr: "groups", circuits: [{ label: "C16 GRUPO A", phase: 0 }, { label: "C16 GRUPO B", phase: 1 }, { label: "C20 GRUPO B", phase: 1 }] }),
  d15: base(1, { dr: "individual", circuits: [{ label: "C16 DDR" }] }),
  d16: base(1, { dps: "1P" }),
  d17: base(2, { generalPoles: 2, dps: "2P" }),
  d18: base(3, { generalPoles: 3, dps: "3P+N" }),
  d19: base(2, { generalPoles: 2, dps: "2P+N", dr: "4P" }),
  d20: base(2, { generalPoles: 2, dps: "2P", dpsBackup: true }),
  d21: base(1, { circuits: [{ label: "C10 ILUM" }, { label: "C16 TUG" }, { label: "C32 SUBQ." }] }),
  d22: base(2, { generalPoles: 2, circuits: [{ label: "C10 ILUM" }, { label: "C16 TUG" }, { label: "C32 SUBQUADRO", poles: 2 }] }),
  d23: base(3, { generalPoles: 3, circuits: [{ label: "C10 ILUM" }, { label: "C16 TUG" }, { label: "C32 SUBQUADRO", poles: 3 }] }),
  d24: base(2, { generalPoles: 2, dr: "4P" }),
  d25: base(2, { circuits: [{ label: "C32 SUBQUADRO", poles: 2 }] }),
  d26: base(2, { generalPoles: 2, dr: "4P" }),
  d27: base(2, { generalPoles: 2, dps: "2P" }),
  d28: base(1, { circuits: [{ label: "C10 ILUM" }, { label: "C16 TUG" }, { label: "C32 TUE" }] }),
  d29: base(3, { generalPoles: 3, comb: "tri", circuits: [{ label: "C16 ILUM" }, { label: "C20 TUG" }, { label: "C32 TUE" }] }),
  d30: base(2, { circuits: [{ label: "C10 ILUM" }, { label: "C16 TUG" }, { label: "C20 TUE" }] }),
};
