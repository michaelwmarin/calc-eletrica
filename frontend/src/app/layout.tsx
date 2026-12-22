import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "CalcElétrica: dimensionamento elétrico NBR 5410",
    template: "%s | CalcElétrica",
  },
  description:
    "Dimensionamento de circuitos, quadro de cargas, lista de materiais e memorial de cálculo para instalações elétricas de baixa tensão (ABNT NBR 5410).",
  applicationName: "CalcElétrica",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
