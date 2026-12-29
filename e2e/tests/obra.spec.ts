import { readFileSync } from "node:fs";
import { expect, open, SITE, test } from "../support/test";

test("cria a obra, dimensiona um circuito e exporta o memorial", async ({ page, account }) => {
  await account.signIn("obra");
  await open(page, "/dashboard");
  await page.getByLabel("Nome da obra").fill("Casa de Exemplo");
  await page.getByRole("button", { name: "Criar obra" }).click();
  await page.waitForURL(`**${SITE}/projeto/*`);
  await expect(page.getByRole("heading", { level: 1, name: "Casa de Exemplo" })).toBeVisible();

  await page.getByLabel("Cômodo", { exact: true }).fill("Banheiro");
  await page.getByLabel("Descrição").fill("Chuveiro");
  await page.getByRole("combobox", { name: "Tipo", exact: true }).selectOption("tue");
  await page.getByLabel("Potência (W)").fill("5500");
  await page.getByRole("combobox", { name: "Tensão", exact: true }).selectOption("220");
  await page.getByRole("combobox", { name: "Polos" }).selectOption("2");
  await page.getByLabel("Distância ao quadro (m)").fill("15");
  await page.getByRole("button", { name: "Adicionar circuito" }).click();

  // 5500 W / 220 V = 25 A
  const row = page.getByRole("row").filter({ hasText: "Chuveiro" }).first();
  await expect(row).toContainText("25,00");
  await expect(row).toContainText(/2P \d+ [BC]/);

  // Os dados do cliente ficam só no navegador
  const key = `calceletrica:pdf_project:${page.url().split("/").pop()}`;
  await page.getByRole("button", { name: "Dados do memorial" }).click();
  await page.getByLabel("Cliente").fill("Cliente de Exemplo");
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), key)).toContain("Cliente de Exemplo");

  const download = page.waitForEvent("download");
  await page.getByRole("dialog").getByRole("button", { name: "Exportar PDF" }).click();
  const file = await (await download).path();
  expect(readFileSync(file).subarray(0, 5).toString()).toBe("%PDF-");
});
