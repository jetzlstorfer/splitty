import { expect, test, type Page } from "./fixtures";
import { storedRecords, useEnglish } from "./helpers";

async function addExpense(page: Page, description: string, amount: string) {
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Description", { exact: true }).fill(description);
  await dialog.getByRole("textbox", { name: "Amount in EUR" }).fill(amount);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

const categories = (page: Page) => page.getByRole("group", { name: "Choose a category", exact: true });
const status = (page: Page) => page.getByRole("status").filter({ hasText: /Assigned|undone/ });

test("sorts unassigned expenses largest first with suggestions, similar matches and undo", async ({ page }, info) => {
  await page.goto("/");
  await useEnglish(page);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await addExpense(page, "Zork", "300");
  await addExpense(page, "Blorp", "120");
  await addExpense(page, "zork", "45.50");
  await addExpense(page, "Quux", "10");
  await addExpense(page, "Billa", "20");

  const prompt = page.locator(".sort-prompt");
  await expect(prompt).toContainText("4 expenses need a category");
  await expect(prompt).toContainText("€475.50");
  await page.screenshot({ path: info.outputPath("sort-prompt.png"), fullPage: true });

  // The statistics page offers the same shortcut.
  await nav.getByRole("button", { name: "Statistics", exact: true }).click();
  await page.locator(".sort-prompt").getByRole("button", { name: "Sort expenses", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sort expenses", level: 1 })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Expenses", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".add-button")).toHaveCount(0);

  const card = page.getByRole("region", { name: "Expense to sort" });
  await expect(card).toContainText("Zork");
  await expect(card).toContainText("€300.00");
  await expect(page.getByText("4 left · €475.50 in total")).toBeVisible();
  const similar = page.getByRole("checkbox", { name: "Also assign 1 similar expense (€45.50)" });
  await expect(similar).toBeChecked();
  await expect(page.getByRole("region", { name: "Up next" }).getByRole("listitem")).toHaveText([/Blorp/, /zork/, /Quux/]);

  // One tap assigns the expense and its similar twin, then advances to the next card.
  await categories(page).getByRole("button", { name: "Groceries", exact: true }).click();
  await expect(status(page)).toContainText("Assigned 2 expenses to Groceries");
  await expect(card).toContainText("Blorp");
  await expect(page.getByRole("progressbar", { name: "2 of 4 sorted" })).toBeVisible();

  await status(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(status(page)).toHaveText("Change undone");
  await expect(card).toContainText("Zork");
  await expect(page.getByRole("progressbar", { name: "0 of 4 sorted" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("sort-similar.png") });

  // Similar matches are optional, and the household's earlier choice becomes a suggestion.
  await similar.uncheck();
  await categories(page).getByRole("button", { name: "Pets", exact: true }).click();
  await expect(status(page)).toContainText("Assigned Zork to Pets");
  await expect(card).toContainText("Blorp");
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(card).toContainText("zork");
  const suggested = page.getByRole("group", { name: "Suggested for this description", exact: true });
  await expect(suggested.getByRole("button")).toHaveText(["Pets"]);
  await page.screenshot({ path: info.outputPath("sort-suggestion.png"), fullPage: true });
  await suggested.getByRole("button", { name: "Pets", exact: true }).click();
  await expect(status(page)).toContainText("Assigned zork to Pets");

  // Skipped expenses come back after the others; jumping ahead uses the up-next list.
  await expect(card).toContainText("Quux");
  await page.getByRole("region", { name: "Up next" }).getByRole("button", { name: /Blorp/ }).click();
  await expect(card).toContainText("Blorp");
  await page.getByRole("button", { name: "Keep as General", exact: true }).click();
  await expect(status(page)).toContainText("Assigned Blorp to General");
  await categories(page).getByRole("button", { name: "Coffee", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Everything has a category" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "4 of 4 sorted" })).toBeVisible();

  for (const [width, height] of [[320, 740], [393, 851], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 393, height: 851 });

  await page.getByRole("button", { name: "Back to expenses", exact: true }).click();
  await expect(page.locator(".sort-prompt")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Expenses", level: 1 })).toBeVisible();
  await expect(page.locator(".sort-prompt")).toHaveCount(0);

  const { entries } = await storedRecords(page) as { entries: Array<{ description: string; category: string; categoryMode?: string; amountCents: number; shareA: number; balanceA: number; revision: number }> };
  const byDescription = Object.fromEntries(entries.map((entry) => [entry.description, entry]));
  expect(byDescription.Zork).toMatchObject({ category: "pets", categoryMode: "manual", amountCents: 30000, shareA: 15000, balanceA: 15000 });
  expect(byDescription.zork).toMatchObject({ category: "pets", categoryMode: "manual", amountCents: 4550 });
  expect(byDescription.Blorp).toMatchObject({ category: "general", categoryMode: "manual" });
  expect(byDescription.Quux).toMatchObject({ category: "coffee", categoryMode: "manual" });
  expect(byDescription.Billa).not.toHaveProperty("categoryMode", "manual");
  await page.screenshot({ path: info.outputPath("sort-done.png"), fullPage: true });
});

test("hides the Expenses prompt for 30 days but keeps it in Statistics", async ({ page }) => {
  await page.goto("/");
  await useEnglish(page);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await addExpense(page, "Zork", "50");
  const prompt = page.locator(".sort-prompt");
  await expect(prompt).toContainText("1 expense needs a category");

  await prompt.getByRole("button", { name: "Hide for 30 days", exact: true }).click();
  await expect(prompt).toHaveCount(0);
  await nav.getByRole("button", { name: "Statistics", exact: true }).click();
  await expect(prompt).toContainText("1 expense needs a category");
  await expect(prompt.getByRole("button", { name: "Hide for 30 days" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Expenses", level: 1 })).toBeVisible();
  await expect(prompt).toHaveCount(0);
  await nav.getByRole("button", { name: "Statistics", exact: true }).click();
  await expect(prompt).toHaveCount(1);
  await nav.getByRole("button", { name: "Expenses", exact: true }).click();
  await expect(prompt).toHaveCount(0);
  const until = await page.evaluate(() => Number(Object.entries(localStorage).find(([key]) => key.startsWith("splitty-sort-expenses-dismissed:"))?.[1]));
  expect(until - Date.now()).toBeGreaterThan(29.9 * 86_400_000);
  expect(until - Date.now()).toBeLessThanOrEqual(30 * 86_400_000);

  await page.clock.setFixedTime(new Date(Date.now() + 31 * 86_400_000));
  await page.reload();
  await expect(prompt.getByRole("button", { name: "Hide for 30 days", exact: true })).toBeVisible();
});

test("lays out the sorting screen on narrow phones and keeps targets tappable", async ({ page }, info) => {
  await page.goto("/");
  await useEnglish(page);
  await addExpense(page, "A fairly long description that has to wrap on a narrow screen", "1234.56");
  await addExpense(page, "Quux", "10");
  await page.locator(".sort-prompt").getByRole("button", { name: "Sort expenses", exact: true }).click();
  for (const [width, height] of [[320, 740], [393, 851], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const heights = await page.locator(".sort-category, .sort-actions .secondary, .sort-next button").evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: info.outputPath(`sort-${width}.png`), fullPage: true });
  }
  // The grid reaches every category, never General or Payment.
  await expect(categories(page).getByRole("button")).toHaveCount(22);
  await expect(categories(page).getByRole("button", { name: /^(General|Payment)$/ })).toHaveCount(0);
});
