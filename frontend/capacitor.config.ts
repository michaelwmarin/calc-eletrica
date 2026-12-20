import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.exemplo.calceletrica",
  appName: "CalcElétrica",
  webDir: "out",
  server: {
    // Mantém /projeto/[id], cookies de sessão e CSRF same-origin via Nginx HTTPS.
    // Para migrar para bundle estático no futuro, remova server.url e adapte Next.js/API.
    url: "https://app.exemplo.local",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
