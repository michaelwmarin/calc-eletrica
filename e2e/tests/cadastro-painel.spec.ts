import { expect, open, openSettings, PASSWORD, SITE, test } from "../support/test";

const CLOSED = "O cadastro público está desativado. Solicite acesso ao administrador.";

test.beforeEach(async ({ watcher }) => {
  watcher.allow(401, "/v1/auth/me");
});

test("o painel abre e fecha o cadastro público, com aceite dos termos", async ({ page, account, api, browser }) => {
  const email = `visitante-${account.screen}@example.com`;
  const visitorContext = await browser.newContext({ ignoreHTTPSErrors: true, baseURL: "https://localhost:8443" });
  const visitor = await visitorContext.newPage();
  const register = (data: object) => visitor.request.post(`${SITE}/api/v1/auth/register`, { data });
  const person = { nome: "Visitante de Exemplo", email, password: PASSWORD, accepted_terms: true };

  // Fechado por padrão
  await open(visitor, "/login");
  await expect(visitor.getByRole("link", { name: "Criar conta" })).toHaveCount(0);
  await open(visitor, "/login?mode=register");
  await expect(visitor).toHaveURL(new RegExp(`${SITE}/cadastro`));
  await expect(visitor.getByText(CLOSED)).toBeVisible();
  await expect(visitor.getByLabel("Nome completo")).toHaveCount(0);
  const refused = await register(person);
  expect([refused.status(), (await refused.json()).detail]).toEqual([403, CLOSED]);

  // Aberto pelo painel, com outra versão dos termos
  await account.signIn("admin");
  await openSettings(page, "Privacidade");
  await page.getByLabel("Versão dos termos").fill("e2e-1");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Dados legais salvos.")).toBeVisible();
  await page.getByRole("button", { name: "Usuários", exact: true }).click();
  // A caixa só muda depois da resposta do servidor
  const allow = page.getByLabel("Permitir cadastro público");
  await allow.click();
  await expect(page.getByText("Cadastro público ativado.")).toBeVisible();
  await expect(allow).toBeChecked();

  await open(visitor, "/login");
  await visitor.getByRole("link", { name: "Criar conta" }).click();
  await visitor.waitForURL(`**${SITE}/cadastro`);
  // O Next.js mantém a tela de login no documento, oculta
  await visitor.getByLabel("Nome completo").fill(person.nome);
  await visitor.getByLabel("E-mail").filter({ visible: true }).fill(email);
  await visitor.getByLabel("Senha", { exact: true }).filter({ visible: true }).fill(PASSWORD);
  const terms = visitor.getByRole("checkbox");
  await expect(terms).not.toBeChecked();
  await visitor.getByRole("button", { name: "Criar conta" }).click();
  expect(await terms.evaluate((box: HTMLInputElement) => box.validity.valueMissing)).toBe(true);
  expect((await register({ ...person, accepted_terms: false })).status()).toBe(422);
  await terms.check();
  await visitor.getByRole("button", { name: "Criar conta" }).click();
  await visitor.waitForURL(`**${SITE}/dashboard`);

  await expect
    .poll(async () => {
      const { items } = await api.json("POST", "/v1/admin/audit-events/search", { q: email, event_type: "auth.register" });
      return items[0]?.details?.terms_version;
    })
    .toBe("e2e-1");

  // Volta ao valor do servidor
  await page.getByRole("button", { name: /Usar o valor do .env/ }).click();
  await expect(page.getByText("Cadastro público desativado.")).toBeVisible();
  await open(visitor, "/cadastro");
  await expect(visitor.getByText(CLOSED)).toBeVisible();
  await visitorContext.close();
});

test("texto próprio aparece como texto, com os cookies abaixo, e pode ser removido", async ({ page, account }) => {
  await account.signIn("admin");
  await openSettings(page, "Privacidade");
  await page.getByLabel("Nome do responsável").fill("Empresa de Exemplo");
  await page.getByLabel("E-mail de contato").fill("contato@example.com");
  await page.getByLabel("Termos de Uso").fill("## Regra própria\n\n<b>sem HTML</b>\n\n- item");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Dados legais salvos.")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("Empresa de Exemplo");

  await open(page, "/termos");
  await expect(page.getByRole("heading", { level: 2, name: "Regra própria" })).toBeVisible();
  await expect(page.getByText("<b>sem HTML</b>")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "session_id" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "calceletrica:pdf_project" })).toBeVisible();

  await openSettings(page, "Privacidade");
  await page.getByRole("button", { name: "Limpar personalização" }).click();
  await page.getByRole("button", { name: "Apagar textos e dados salvos" }).click();
  await expect(page.getByText("Personalização removida.")).toBeVisible();
  await open(page, "/termos");
  await expect(page.getByRole("heading", { level: 2, name: "Os resultados precisam de verificação" })).toBeVisible();
});
