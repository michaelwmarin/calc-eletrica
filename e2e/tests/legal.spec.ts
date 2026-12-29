import { expect, open, SITE, test } from "../support/test";

test("privacidade e termos abrem sem conta e sem cookies", async ({ page }) => {
  for (const [path, title] of [
    ["/privacidade", "Política de Privacidade"],
    ["/termos", "Termos de Uso e Cookies"],
  ]) {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/^Versão vigente: \d{4}-\d{2}-\d{2}$/)).toBeVisible();
    // Sem LEGAL_*: texto neutro, sem rótulo vazio
    await expect(page.getByText("procure quem forneceu o acesso")).toBeVisible();
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  }
  await expect(page.getByRole("rowheader")).toHaveText(["session_id", "csrf_token"]);

  await page.getByRole("link", { name: "Privacidade", exact: true }).click();
  await page.waitForURL(`**${SITE}/privacidade`);
  await expect(page.getByRole("rowheader", { name: "calceletrica:pdf_project" })).toBeVisible();
  await expect(page.getByText("Sair da conta não apaga esses dados.")).toBeVisible();
  expect(await page.context().cookies()).toEqual([]);
});
