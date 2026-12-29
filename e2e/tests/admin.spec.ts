import { expect, expectNoSideScroll, openSettings, PASSWORD, test } from "../support/test";

test("administrador cria uma conta, e a criação aparece na auditoria", async ({ page, account, api, playwright }) => {
  const email = `nova-${account.screen}@example.com`;
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await account.signIn("admin");
  await openSettings(page, "Usuários");
  await page.getByRole("button", { name: "Novo usuário" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo usuário" });
  await dialog.getByLabel("Nome completo").fill("Pessoa Nova");
  await dialog.getByLabel("E-mail").fill(email);
  await dialog.getByLabel("Senha inicial").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Criar usuário" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Conta de Pessoa Nova criada.")).toBeVisible();

  await page.getByLabel("Buscar por nome ou e-mail").fill(email);
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(1);
  await expect(page.locator("tbody tr")).toHaveCount(1);

  // Em outra sessão, para não trocar a do administrador
  const visitor = await playwright.request.newContext({ baseURL: "https://localhost:8443", ignoreHTTPSErrors: true });
  const login = await visitor.post("/eletrica/api/v1/auth/login", { data: { email, password: PASSWORD } });
  expect(login.status()).toBe(200);
  expect((await visitor.post("/eletrica/api/v1/auth/login", { data: { email, password: "errada" } })).status()).toBe(401);
  await visitor.dispose();

  // A gravação é feita em segundo plano
  await expect
    .poll(async () => (await api.json("POST", "/v1/admin/audit-events/search", { q: email })).total)
    .toBeGreaterThanOrEqual(2);
  await page.getByRole("button", { name: "Auditoria", exact: true }).click();
  await page.getByLabel("Evento").selectOption("admin.user_created");
  const row = page.getByRole("row").filter({ hasText: `n***@example.com` }).first();
  await expect(row).toContainText("Usuário criado");
  await expect(row).toContainText("Sucesso");
  await expect(row).toContainText(account.email("admin"));
  await expectNoSideScroll(page, "auditoria");

  await page.getByLabel("Evento").selectOption("");
  await page.getByLabel("Resultado").selectOption("failure");
  await page.getByRole("searchbox", { name: "Buscar" }).fill(email);
  await page.getByRole("button", { name: "Buscar na auditoria" }).click();
  await expect(page.locator("tbody tr").first()).toContainText("Falha");
  await expect(page.locator("tbody")).not.toContainText("Sucesso");

  // O termo da busca nunca vai na URL, que fica nos logs de acesso
  expect(urls.filter((url) => decodeURIComponent(url).includes("example.com"))).toEqual([]);
});
