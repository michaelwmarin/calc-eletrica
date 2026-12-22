export function fmtNum(val: number, maxFrac = 0, minFrac = 0): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  }).format(val);
}

export function fmtPct(val: number): string {
  return fmtNum(val, 2, 2) + "%";
}

export const SISTEMA_LABEL: Record<string, string> = {
  monofasico: "Monofásico",
  bifasico: "Bifásico",
  trifasico: "Trifásico",
};

export const LOCAL_LABEL: Record<string, string> = {
  residencial: "Residencial",
  comercial: "Comercial",
  industrial: "Industrial",
};

// Mesmas cores usadas no memorial em PDF (backend/app/services/pdf_report.py)
export const FASE_COR: Record<string, string> = {
  R: "#b23a30",
  S: "#a8741a",
  T: "#4b5a68",
};
