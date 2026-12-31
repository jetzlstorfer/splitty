import { expect, test, type Locator, type Page } from "./fixtures";
import { chooseOption } from "./controls";

const sport = (scope: Page | Locator) => scope.getByRole("img", { name: "Sport", exact: true });

async function addGerman(page: Page, description: string, amount = "12,34") {
  await page.locator(".add-button").click();
  const dialog = page.getByRole("dialog", { name: "Ausgabe hinzufügen" });
  await dialog.getByLabel("Beschreibung", { exact: true }).fill(description);
  await dialog.getByRole("textbox", { name: "Betrag in EUR" }).fill(amount);
  return dialog;
}

async function saveGerman(page: Page) {
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}

test("German is the default and category icons update while typing, saving and editing", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 851 });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { name: /^Ausgaben/, level: 1 })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Nicht angemeldet · nur auf diesem Gerät gespeichert");
  const dialog = await addGerman(page, "Billa");
  for (const [term, category] of [
    ["Billa", "Lebensmittel"], ["Tanken", "Tanken"],
    ["Apotheke", "Apotheke"], ["groceries", "Lebensmittel"]
  ]) {
    await dialog.getByLabel("Beschreibung", { exact: true }).fill(term);
    await expect(dialog.getByRole("img", { name: category, exact: true })).toBeVisible();
    await expect(dialog.locator(".category-detected")).toHaveText(`Erkannt: ${category}`);
  }
  await dialog.getByLabel("Beschreibung", { exact: true }).fill("Hofer");
  await dialog.getByRole("textbox", { name: "Betrag in EUR" }).fill("12,345");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Gib einen Betrag mit höchstens zwei Nachkommastellen ein.");
  await dialog.getByRole("textbox", { name: "Betrag in EUR" }).fill("12,34");
  await dialog.getByLabel("Datum", { exact: true }).fill("2026-10-01");
  await saveGerman(page);
  await expect(page.locator(".month-heading")).toHaveText(/^Oktober( 2026)?$/);
  await expect(page.locator(".balance-amount")).toContainText("6,17");
  let row = page.locator(".expense-row").filter({ hasText: "Hofer" });
  await expect(row.getByRole("img", { name: "Lebensmittel", exact: true })).toBeVisible();
  await row.click();
  await page.getByLabel("Beschreibung", { exact: true }).fill("Tanken");
  await expect(page.getByRole("dialog").getByRole("img", { name: "Tanken", exact: true })).toBeVisible();
  await saveGerman(page);
  row = page.locator(".expense-row").filter({ hasText: "Tanken" });
  await expect(row.getByRole("img", { name: "Tanken", exact: true })).toBeVisible();
  await row.click();
  await chooseOption(page, page.getByLabel("Kategorie", { exact: true }), "Lebensmittel");
  await expect(page.getByRole("dialog").getByRole("img", { name: "Lebensmittel", exact: true })).toBeVisible();
  await saveGerman(page);
  await row.click();
  await expect(page.getByLabel("Kategorie", { exact: true })).toHaveText("Lebensmittel");
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  await page.getByRole("button", { name: "Suche", exact: true }).click();
  await page.getByLabel("Ausgaben suchen", { exact: true }).fill("Lebensmittel");
  await expect(row).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("german-expense-icons.png") });
});

test("Sport shows a soccer ball, is selectable, persists and appears in search, statistics and the English list", async ({ page }, info) => {
  await page.goto("/");
  const dialog = await addGerman(page, "Hallenbad");
  await expect(sport(dialog)).toBeVisible();
  await expect(sport(dialog).locator("svg")).toHaveClass(/lucide-soccer-ball/);
  await chooseOption(page, dialog.getByLabel("Kategorie", { exact: true }), "Sport");
  await dialog.getByLabel("Beschreibung", { exact: true }).fill("Vereinsbeitrag");
  await saveGerman(page);
  await page.reload();
  const row = page.locator(".expense-row").filter({ hasText: "Vereinsbeitrag" });
  await expect(sport(page.locator(".expense-row"))).toBeVisible();
  await expect(sport(row).locator("svg")).toHaveClass(/lucide-soccer-ball/);
  await page.getByText("Vereinsbeitrag", { exact: true }).click();
  await expect(page.getByLabel("Kategorie", { exact: true })).toHaveText("Sport");
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  await page.getByRole("button", { name: "Suche", exact: true }).click();
  await page.getByLabel("Ausgaben suchen", { exact: true }).fill("Sport");
  await expect(page.getByText("Vereinsbeitrag", { exact: true })).toBeVisible();
  await expect(sport(row).locator("svg")).toHaveClass(/lucide-soccer-ball/);
  await page.getByRole("button", { name: "Statistik", exact: true }).click();
  await expect(page.locator(".statistics-categories li").filter({ hasText: "Sport" })).toBeVisible();
  await expect(sport(page.locator(".statistics-category-icon")).locator("svg")).toHaveClass(/lucide-soccer-ball/);
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await chooseOption(page, page.getByLabel("App-Sprache", { exact: true }), "English");
  await page.getByRole("button", { name: "Expenses", exact: true }).click();
  await expect(sport(page.locator(".expense-row"))).toBeVisible();
  await page.screenshot({ path: info.outputPath("sports-soccer-ball.png") });
  await row.screenshot({ path: info.outputPath("sports-soccer-ball-detail.png") });
  for (const width of [320, 393, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await expect(sport(row).locator("svg")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});

test("language persists offline and does not change expenses or manual categories", async ({ page, context }, info) => {
  await page.goto("/");
  const dialog = await addGerman(page, "Apotheke", "20,00");
  await chooseOption(page, dialog.getByLabel("Kategorie", { exact: true }), "Allgemein");
  await saveGerman(page);
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await expect(page.getByLabel("App-Sprache", { exact: true })).toHaveText("Deutsch");
  await page.getByLabel("Erste Person", { exact: true }).fill("Alex");
  await page.getByLabel("Zweite Person", { exact: true }).fill("Sam");
  await page.getByRole("heading", { name: "Sprache", exact: true }).click();
  await chooseOption(page, page.getByLabel("App-Sprache", { exact: true }), "English");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Not signed in · saved only on this device");
  await expect(page.getByLabel("First person", { exact: true })).toHaveValue("Alex");
  await expect(page.getByLabel("Second person", { exact: true })).toHaveValue("Sam");
  await page.getByRole("button", { name: "Expenses", exact: true }).click();
  await expect(page.getByText("Apotheke", { exact: true })).toBeVisible();
  await expect(page.locator(".balance-amount")).toContainText("10.00");
  await expect(page.locator(".expense-row").getByRole("img", { name: "General", exact: true })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByText("Apotheke", { exact: true }).click();
  await expect(page.getByLabel("Category", { exact: true })).toHaveText("General");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await chooseOption(page, page.getByLabel("App language", { exact: true }), "Deutsch");
  await expect(page.getByLabel("Erste Person", { exact: true })).toHaveValue("Alex");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.locator(".balance-amount")).toContainText("10,00");
  await expect(page.locator(".expense-row").getByRole("img", { name: "Allgemein", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await page.screenshot({ path: info.outputPath("german-settings.png"), fullPage: true });
  await context.setOffline(false);
});

test("payer labels always use household member names", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await page.getByLabel("Erste Person", { exact: true }).fill("Alex");
  await page.getByLabel("Erste Person", { exact: true }).press("Tab");
  await page.getByLabel("Zweite Person", { exact: true }).fill("Sam");
  await page.getByLabel("Zweite Person", { exact: true }).press("Tab");
  await page.getByRole("button", { name: "Ausgaben", exact: true }).click();

  const dialog = await addGerman(page, "Billa");
  const payers = dialog.getByRole("group", { name: "Bezahlt von" });
  await expect(payers.locator("label")).toHaveText(["Alex", "Sam"]);
  await payers.getByRole("radio", { name: "Sam", exact: true }).check();
  await saveGerman(page);
  await expect(page.locator(".expense-row .entry-description small")).toContainText("Sam hat");
});

test("German import feedback, existing category icons, and translations preserve source descriptions", async ({ page }) => {
  await page.goto("/");
  const csv = "Datum,Beschreibung,Kategorie,Kosten,Währung,Alex,Sam\n"
    + "2024-01-01,Billa,Allgemein,10.00,EUR,5.00,-5.00\n"
    + "2024-01-02,Tanken,Allgemein,20.00,EUR,10.00,-10.00\n"
    + "2024-01-03,Putzfrau,Reinigung,10.00,EUR,5.00,-5.00\n"
    + "2024-01-04,Friseur,Allgemein,10.00,EUR,5.00,-5.00\n"
    + "2024-01-05,Apotheke,Medikamente,10.00,EUR,5.00,-5.00\n"
    + "2024-01-06,Payment,Zahlung,10.00,EUR,-10.00,10.00\n"
    + "2024-01-07,Gesamtbilanz,,,EUR,20.00,-20.00\n";
  await page.getByRole("button", { name: "Suche", exact: true }).click();
  await page.getByRole("button", { name: "Importieren", exact: true }).click();
  await page.getByRole("button", { name: "Importieren", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  const file = dialog.getByLabel("Splitwise-CSV", { exact: true });
  await file.setInputFiles({ name: "synthetic.csv", mimeType: "text/csv", buffer: Buffer.from(csv.replace("10.00,EUR", "10.00,USD")) });
  await dialog.getByRole("button", { name: "Importvorschau", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Zeile 2: Es wird nur EUR unterstützt");
  await expect(dialog.getByRole("button", { name: "Import bestätigen", exact: true })).toBeDisabled();
  await file.setInputFiles({ name: "synthetic.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await dialog.getByRole("button", { name: "Importvorschau", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "6 neue Einträge", exact: true })).toBeVisible();
  await expect(dialog.getByText("Stimmt mit dem Endsaldo deines Exports überein.")).toBeVisible();
  await dialog.getByRole("button", { name: "Import bestätigen", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Ausgaben", exact: true }).click();
  for (const [description, category] of [
    ["Billa", "Lebensmittel"], ["Tanken", "Tanken"], ["Putzfrau", "Reinigung"],
    ["Friseur", "Friseur"], ["Apotheke", "Apotheke"], ["Payment", "Zahlung"]
  ]) {
    const row = page.locator(".expense-row").filter({ has: page.getByText(description, { exact: true }) });
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByRole("img", { name: category, exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await chooseOption(page, page.getByLabel("App-Sprache", { exact: true }), "English");
  await page.getByRole("button", { name: "Expenses", exact: true }).click();
  await expect(page.locator(".balance-amount")).toContainText("20.00");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByLabel("Search expenses", { exact: true }).fill("Groceries");
  await expect(page.getByText("Billa", { exact: true })).toBeVisible();
  await expect(page.locator(".expense-row").getByRole("img", { name: "Groceries", exact: true })).toBeVisible();
});
