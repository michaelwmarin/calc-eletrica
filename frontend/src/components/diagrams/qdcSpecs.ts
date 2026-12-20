import type { WiringDiagram } from "@/data/diagrams";

export type PhaseCount = 1 | 2 | 3;
export type DrPoles = "none" | "2P" | "4P" | "groups" | "individual";
export type DpsPoles = "none" | "1P" | "2P" | "3P" | "3P+N";

export interface QdcSpec {
  phases: PhaseCount;
  voltage: "127/220V" | "220/380V";
  generalPoles: 1 | 2 | 3;
  generalRating: "63A" | "50A";
  dps: DpsPoles;
  dpsPosition: "none" | "upstream" | "downstream" | "retaguarda";
  dr: DrPoles;
  comb: "none" | "mono" | "bi" | "tri";
  bep: boolean;
  subquadro: boolean;
  tue: boolean;
  circuits: { label: string; rating: "C10" | "C16" | "C20" | "C32" }[];
}

const base = (n: PhaseCount, voltage: QdcSpec["voltage"], extra: Partial<QdcSpec>): QdcSpec => ({
  phases: n,
  voltage,
  generalPoles: n,
  generalRating: "63A",
  dps: "none",
  dpsPosition: "none",
  dr: "none",
  comb: "none",
  bep: false,
  subquadro: false,
  tue: false,
  circuits: [
    { label: "C10 ILUM", rating: "C10" },
    { label: "C16 TUG", rating: "C16" },
    { label: "C20 TUE", rating: "C20" },
  ],
  ...extra,
});

export const QDC_SPECS: Record<WiringDiagram["svgVariant"], QdcSpec> = {
  d01: base(1, "127/220V", {}),
  d02: base(2, "127/220V", { generalPoles: 2, comb: "bi" }),
  d03: base(3, "127/220V", { generalPoles: 3, comb: "tri" }),
  d04: base(3, "220/380V", { generalPoles: 3, comb: "tri" }),
  d05: base(1, "127/220V", { bep: true }),
  d06: base(1, "127/220V", {}),
  d07: base(1, "127/220V", { comb: "mono" }),
  d08: base(2, "127/220V", { generalPoles: 2, comb: "bi" }),
  d09: base(3, "127/220V", { generalPoles: 3, comb: "tri" }),
  d10: base(2, "127/220V", { circuits: [{ label:"C10 ILUM",rating:"C10"},{label:"C16 TUG",rating:"C16"},{label:"C32 TUE",rating:"C32"}] }),
  d11: base(1, "127/220V", { dr: "2P", circuits: [{label:"C16 GRUPO A",rating:"C16"},{label:"C20 GRUPO B",rating:"C20"}] }),
  d12: base(2, "127/220V", { generalPoles: 2, dr: "2P" }),
  d13: base(3, "127/220V", { generalPoles: 3, dr: "4P" }),
  d14: base(2, "127/220V", { generalPoles: 2, dr: "groups", circuits: [{label:"C16 GRUPO A",rating:"C16"},{label:"C16 GRUPO B",rating:"C16"},{label:"C20 GRUPO B",rating:"C20"}] }),
  d15: base(1, "127/220V", { dr: "individual", circuits: [{label:"C16 DDR",rating:"C16"}] }),
  d16: base(1, "127/220V", { dps: "1P", dpsPosition: "upstream" }),
  d17: base(2, "127/220V", { generalPoles: 2, dps: "2P", dpsPosition: "upstream" }),
  d18: base(3, "127/220V", { generalPoles: 3, dps: "3P+N", dpsPosition: "upstream" }),
  d19: base(2, "127/220V", { generalPoles: 2, dps: "2P", dpsPosition: "upstream", dr: "2P" }),
  d20: base(2, "127/220V", { generalPoles: 2, dps: "2P", dpsPosition: "retaguarda" }),
  d21: base(1, "127/220V", { subquadro: true, circuits: [{label:"C32 SUBQUADRO",rating:"C32"}] }),
  d22: base(2, "127/220V", { generalPoles: 2, subquadro: true, circuits: [{label:"C32 SUBQUADRO",rating:"C32"}] }),
  d23: base(3, "127/220V", { generalPoles: 3, subquadro: true, circuits: [{label:"C32 SUBQUADRO",rating:"C32"}] }),
  d24: base(2, "127/220V", { generalPoles: 2, subquadro: true, dr: "groups" }),
  d25: base(2, "127/220V", { subquadro: true, circuits: [{label:"C32 SECCIONAMENTO",rating:"C32"}] }),
  d26: base(2, "127/220V", { generalPoles: 2, dr: "groups" }),
  d27: base(2, "127/220V", { generalPoles: 2, dps: "2P", dpsPosition: "upstream" }),
  d28: base(1, "127/220V", { tue: true, circuits: [{label:"C32 TUE",rating:"C32"}] }),
  d29: base(3, "220/380V", { generalPoles: 3, comb: "tri", circuits: [{label:"C16 ILUM",rating:"C16"},{label:"C20 TUG",rating:"C20"},{label:"C32 TUE",rating:"C32"}] }),
  d30: base(2, "127/220V", { bep: true, circuits: [{label:"C10 ILUM",rating:"C10"},{label:"C16 TUG",rating:"C16"},{label:"C20 TUE",rating:"C20"}] }),
};
