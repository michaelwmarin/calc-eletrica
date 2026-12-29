import { API, expect, expectNoSideScroll, open, PASSWORD, SITE, test } from "../support/test";

test("entra pelo formulário e sai", async ({ page, account, watcher }) => {
  watcher.allow(401, "/v1/auth/login");
  watcher.allow(401, "/v1/auth/me");
  await open(page, "/login");
  await page.getByLabel("E-mail").fill(account.email("entrada"));
  await page.getByLabel("Senha", { exact: true }).fill("senha-errada");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();

  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(`**${SITE}/dashboard`);
  await expect(page.getByRole("heading", { level: 1, name: "Obras" })).toBeVisible();

  const cookies = await page.context().cookies();
  expect(cookies.map((cookie) => [cookie.name, cookie.path, cookie.httpOnly, cookie.secure]).sort()).toEqual([
    ["csrf_token", SITE, false, true],
    ["session_id", SITE, true, true],
  ]);

  await page.getByRole("button", { name: "Sair" }).click();
  await page.waitForURL(`**${SITE}/login`);
  expect(await page.context().cookies()).toEqual([]);
  expect((await page.request.get(`${API}/v1/auth/me`)).status()).toBe(401);
});

test("usuário comum não abre as configurações", async ({ page, account, watcher }) => {
  watcher.allow(403, "/v1/admin/settings");
  await account.signIn("entrada");
  await open(page, "/admin/configuracoes");
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Usuários" })).toHaveCount(0);
});

test("rodapé legal em todas as telas, sem rolagem lateral", async ({ page, account, api, watcher }) => {
  watcher.allow(401, "/v1/auth/me");
  const check = async (path: string) => {
    await open(page, path);
    const links = page.getByRole("navigation", { name: "Informações legais" });
    await expect(links.getByRole("link", { name: "Privacidade" }), path).toHaveAttribute("href", `${SITE}/privacidade`);
    await expect(links.getByRole("link", { name: "Termos e cookies" }), path).toHaveAttribute("href", `${SITE}/termos`);
    await expectNoSideScroll(page, path);
  };
  for (const path of ["/", "/login", "/cadastro", "/esqueci-senha", "/redefinir-senha", "/diagramas", "/privacidade", "/termos"]) {
    await check(path);
  }
  await account.signIn("admin");
  const { id } = await api.json("POST", "/v1/projects", { nome_obra: "Obra do rodapé" });
  for (const path of ["/dashboard", "/perfil", "/admin/configuracoes", `/projeto/${id}`]) await check(path);
});

test("a documentação da API fica fechada por padrão", async ({ page }) => {
  for (const path of ["/docs", "/openapi.json", "/redoc"]) {
    expect((await page.request.get(API + path)).status(), path).toBe(404);
  }
});
