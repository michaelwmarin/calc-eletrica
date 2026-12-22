import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim() || "https://app.exemplo.local";

const config: CapacitorConfig = {
  appId: "com.exemplo.calceletrica",
  appName: "CalcElétrica",
  webDir: "out",
  server: {
    // Mantém /projeto/[id], cookies de sessão e CSRF same-origin via Nginx HTTPS.
    // Defina CAPACITOR_SERVER_URL ao sincronizar para apontar para seu domínio oficial.
    // Para migrar para bundle estático no futuro, remova server.url e adapte Next.js/API.
    url: serverUrl,
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;

