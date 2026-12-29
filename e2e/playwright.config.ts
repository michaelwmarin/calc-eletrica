import { defineConfig } from "@playwright/test";

/** Os nomes também identificam as contas criadas pelo seed.py. */
const SCREENS = [
  { name: "celular", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
];
const SHARED = "**/*-painel.spec.ts";

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: Number(process.env.E2E_WORKERS || 2),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "https://localhost:8443",
    // Certificado criado por check-e2e.sh a cada execução
    ignoreHTTPSErrors: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    ...SCREENS.map(({ name, use }) => ({ name, use, testIgnore: SHARED })),
    // Mudam o cadastro público e os textos legais, que são de todo o site: depois dos outros, uma tela por vez
    ...SCREENS.map(({ name, use }, index) => ({
      name: `painel-${name}`,
      use,
      testMatch: SHARED,
      fullyParallel: false,
      dependencies: index === 0 ? SCREENS.map((screen) => screen.name) : [`painel-${SCREENS[index - 1].name}`],
    })),
  ],
});
