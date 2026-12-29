import { type APIResponse, expect, type Page, test as base } from "@playwright/test";

export const SITE = "/eletrica";
export const API = `${SITE}/api`;
export const PASSWORD = process.env.E2E_PASSWORD ?? "";

type Role = "admin" | "entrada" | "obra";

/** Conta criada pelo seed.py para esta tela. */
export class Account {
  constructor(
    private page: Page,
    readonly screen: string
  ) {}

  email(role: Role): string {
    return `${role}-${this.screen}@example.com`;
  }

  /** Entra pela API: o formulário de login tem teste próprio. */
  async signIn(role: Role): Promise<void> {
    const response = await this.page.request.post(`${API}/v1/auth/login`, {
      data: { email: this.email(role), password: PASSWORD },
    });
    expect(response.status(), "login").toBe(200);
  }
}

/** API com a sessão da página, para preparar dados e conferir o que foi gravado. */
export class Api {
  constructor(private page: Page) {}

  async send(method: string, path: string, data?: unknown): Promise<APIResponse> {
    const csrf = (await this.page.context().cookies()).find((cookie) => cookie.name === "csrf_token");
    return this.page.request.fetch(API + path, { method, data, headers: csrf ? { "X-CSRF-Token": csrf.value } : {} });
  }

  async json(method: string, path: string, data?: unknown) {
    const response = await this.send(method, path, data);
    expect(response.ok(), `${method} ${path}: ${response.status()}`).toBe(true);
    return response.json();
  }
}

/** Guarda erros do console, exceções e pedidos a outros sites; o teste falha se sobrar algum não previsto. */
export class Watcher {
  private problems: string[] = [];
  private expected: { status: number; url: string }[] = [];

  constructor(page: Page) {
    page.on("pageerror", (error) => this.problems.push(`exceção: ${error.stack ?? error.message}`));
    page.on("request", (request) => {
      const { protocol, host } = new URL(request.url());
      if (protocol.startsWith("http") && host !== "localhost:8443") this.problems.push(`outro site: ${request.url()}`);
    });
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const { url } = message.location();
      const known = this.expected.some((e) => url.endsWith(e.url) && message.text().includes(`status of ${e.status}`));
      if (!known) this.problems.push(`console: ${message.text()} [${url}]`);
    });
  }

  /** O navegador registra no console toda resposta de erro: declare a que o teste provoca. */
  allow(status: number, url: string): void {
    this.expected.push({ status, url });
  }

  check(): void {
    expect(this.problems, "erros no navegador").toEqual([]);
  }
}

interface Fixtures {
  account: Account;
  api: Api;
  watcher: Watcher;
}

export const test = base.extend<Fixtures>({
  account: async ({ page }, use, info) => use(new Account(page, info.project.name.replace("painel-", ""))),
  api: async ({ page }, use) => use(new Api(page)),
  // auto: vale para todos os testes, mesmo os que não a citam
  watcher: [
    async ({ page }, use) => {
      const watcher = new Watcher(page);
      await use(watcher);
      watcher.check();
    },
    { auto: true },
  ],
});

export { expect };

/** Abre a página já interativa: antes da consulta do rodapé, o React descartaria o que fosse digitado. */
export async function open(page: Page, path: string): Promise<void> {
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/v1/auth/capabilities")),
    page.goto(SITE + path),
  ]);
}

export async function openSettings(page: Page, tab: string): Promise<void> {
  await open(page, "/admin/configuracoes");
  await page.getByRole("button", { name: tab, exact: true }).click();
}

/** Nada na página passa da largura da tela. */
export async function expectNoSideScroll(page: Page, where: string): Promise<void> {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, `${where}: rolagem lateral`).toBeLessThanOrEqual(0);
}
