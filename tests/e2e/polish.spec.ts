import { expect, test, type Locator, type Page } from "./fixtures";
import { useEnglish } from "./helpers";
import { confirmAction } from "./controls";

async function save(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

async function addExpense(page: Page, description: string, amount = "12") {
  await page.getByRole("button", { name: "Add expense", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Description", { exact: true }).fill(description);
  await dialog.getByRole("textbox", { name: "Amount in EUR" }).fill(amount);
  await save(page);
}

async function pay(page: Page, amount: string) {
  await page.getByRole("button", { name: "Settle up", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Amount in EUR" }).fill(amount);
  await dialog.getByRole("group", { name: "Paid by" }).getByRole("radio").nth(1).check();
  await save(page);
}

async function iconStyle(icon: Locator) {
  return icon.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, background: style.backgroundColor };
  });
}

function contrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const [r, g, b] = color.match(/\d+/g)!.slice(0, 3).map((value) => {
      const channel = Number(value) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return r * .2126 + g * .7152 + b * .0722;
  };
  const first = luminance(foreground), second = luminance(background);
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`local saves, logo pulses and genuine settlements get feedback with motion: ${reducedMotion}`, async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion });
    await useEnglish(page);
    await context.setOffline(true);
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    const motion = reducedMotion === "no-preference";
    const balance = page.locator(".balance-amount");
    const rolling = balance.locator('[aria-hidden="true"]');
    const feedback = page.locator(".save-feedback");
    const mark = page.locator(".settled-mark");
    const icon = page.locator(".topbar .brand-mark");
    const expectPulse = async () => {
      await expect(icon).toHaveClass(/is-saving/);
      await expect(icon).toHaveCSS("animation-name", motion ? "sync-heartbeat" : "none");
      await expect(icon).toHaveCSS("animation-iteration-count", "1");
      await expect(icon).not.toHaveCSS("box-shadow", "none");
      await expect(page.locator(".sync-pill")).toHaveAttribute("aria-busy", "false");
    };
    const expectNoPulse = async () => {
      await expect(icon).not.toHaveClass(/is-saving|is-syncing/);
      await expect(icon).toHaveCSS("animation-name", "none");
      await expect(icon).toHaveCSS("box-shadow", "none");
    };
    // An empty ledger is not celebrated as settled; the first expense comes first.
    await expect(page.locator(".balance-card")).toContainText("No shared expenses yet");
    await expect(page.locator(".settled-note")).toHaveCount(0);
    await expect(mark).toHaveCount(0);

    await page.getByRole("button", { name: "Add expense", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Description", { exact: true }).fill("Coffee together");
    await dialog.getByRole("textbox", { name: "Amount in EUR" }).fill("12.345");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(feedback).toHaveCount(0);
    await expect(page.locator(".saved-row-glow")).toHaveCount(0);
    await expectNoPulse();
    await dialog.getByRole("textbox", { name: "Amount in EUR" }).fill("12");
    await save(page);

    await expect(feedback).toHaveText("Expense saved on this device");
    await expect(feedback.locator("..")).toHaveAttribute("aria-live", "polite");
    await expect(feedback).toHaveCSS("animation-name", motion ? "fade-in" : "none");
    await expect(page.locator(".saved-row-glow")).toHaveCSS("animation-name", motion ? "saved-row-in" : "none");
    if (motion) {
      await expect(rolling).toHaveText("€0.00");
      await page.clock.runFor(96);
      const rising = Number((await rolling.innerText()).replace("€", ""));
      expect(rising).toBeGreaterThan(0);
      expect(rising).toBeLessThan(6);
      await expect(balance).toMatchAriaSnapshot(`- text: €6.00`);
    } else {
      await expect(balance).toHaveText("€6.00");
      await expect(rolling).toHaveCount(0);
    }
    await expect(page.getByRole("button", { name: "Add expense", exact: true })).toBeFocused();
    await expectPulse();
    await page.clock.fastForward(motion ? 4499 - 96 : 4499);
    await expect(balance).toHaveText("€6.00");
    await expect(feedback).toHaveCount(1);
    await page.clock.fastForward(1);
    await expect(feedback).toHaveCount(0);
    await expectNoPulse();
    await expect(page.locator(".saved-row-glow")).toHaveCount(0);

    await page.getByText("Coffee together", { exact: true }).click();
    await dialog.getByLabel("Description", { exact: true }).fill("Coffee with you");
    await save(page);
    await expect(page.locator(".expense-row").filter({ hasText: "Coffee with you" }).locator(".saved-row-glow")).toHaveCount(1);
    await expect(feedback).toHaveText("Expense saved on this device");
    await expectNoPulse();
    await pay(page, "2");
    let interrupted = "";
    if (motion) {
      await expect(balance).toMatchAriaSnapshot(`- text: €4.00`);
      await page.clock.runFor(160);
      interrupted = await rolling.innerText();
      const falling = Number(interrupted.replace("€", ""));
      expect(falling).toBeGreaterThan(4);
      expect(falling).toBeLessThan(6);
    } else {
      await expect(balance).toHaveText("€4.00");
    }
    await expect(mark).toHaveCount(0);
    await expect(feedback).toHaveText("Payment saved on this device");
    await expectNoPulse();

    await pay(page, "4");
    if (motion) {
      await expect(balance).toMatchAriaSnapshot(`- text: €0.00`);
      await expect(rolling).toHaveText(interrupted);
      await page.clock.runFor(600);
    }
    await expect(balance).toHaveText("€0.00");
    await expect(mark).toHaveClass(/celebrate/);
    await expect(mark).toHaveCSS("animation-name", motion ? "settled-pop" : "none");
    await expect(page.locator(".settled-sparkles")).toHaveCSS("animation-name", motion ? "settled-sparkle" : "none");
    await expect(feedback).toHaveText("Payment saved on this device");
    await expect(page.getByRole("button", { name: "Settle up", exact: true })).toBeFocused();
    await expectNoPulse();
    await page.clock.fastForward(4500);
    await expect(feedback).toHaveCount(0);
    await expect(mark).not.toHaveClass(/celebrate/);
    await expectNoPulse();
    await expect(page.locator(".settled-sparkles")).toHaveCount(0);

    await page.locator(".expense-row").filter({ hasText: "Payment" }).first().click();
    await dialog.getByLabel("Description", { exact: true }).fill("Settled together");
    await save(page);
    await expect(page.locator(".balance-amount")).toContainText("0.00");
    await expect(mark).not.toHaveClass(/celebrate/);

    await page.getByRole("navigation").getByRole("button", { name: "To-dos", exact: true }).click();
    await page.getByRole("button", { name: "Add to-do", exact: true }).click();
    await dialog.getByLabel("Title", { exact: true }).fill(" ");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expectNoPulse();
    await dialog.getByLabel("Title", { exact: true }).fill("Call dentist");
    await save(page);
    await expectPulse();
    await page.clock.fastForward(1800);
    await expectNoPulse();
    await page.getByText("Call dentist", { exact: true }).click();
    await dialog.getByLabel("Title", { exact: true }).fill("Call dentist edited");
    await save(page);
    await expectNoPulse();
    await page.getByRole("checkbox").click();
    await expect(page.getByRole("checkbox")).toBeChecked();
    await expectNoPulse();
    await page.getByText("Call dentist edited", { exact: true }).click();
    await dialog.getByRole("button", { name: "Delete to-do", exact: true }).click();
    await confirmAction(page, "Delete to-do");
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(0);
    await expectNoPulse();

    await page.getByRole("navigation").getByRole("button", { name: "Statistics", exact: true }).click();
    await expect(feedback).toHaveCount(0);
    await context.setOffline(false);
    await page.getByRole("navigation").getByRole("button", { name: "Expenses", exact: true }).click();
    await expect(mark).not.toHaveClass(/celebrate/);
    await page.clock.resume();
    await page.reload();
    await expect(page.locator(".balance-amount")).toContainText("0.00");
    await expect(mark).not.toHaveClass(/celebrate/);
    await expect(feedback).toHaveCount(0);
  });
}

test("category colors are consistent, accessible and responsive across both themes", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await useEnglish(page);
  const nav = page.getByRole("navigation");
  const categories = [
    ["Coffee date", "coffee"], ["Shopping together", "shopping"], ["Travel", "travel"],
    ["Pharmacy", "pharmacy"], ["Groceries", "groceries"]
  ];
  for (const [description] of categories) await addExpense(page, description);

  for (const width of [320, 393, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await nav.getByRole("button", { name: "Expenses", exact: true }).click();
      const colors = new Map<string, { color: string; background: string }>();
      for (const [description, category] of categories) {
        const row = page.locator(".expense-row").filter({ hasText: description });
        const icon = row.locator(".entry-icon");
        await expect(icon).toHaveAttribute("data-category", category);
        const style = await iconStyle(icon);
        expect(contrast(style.color, style.background)).toBeGreaterThanOrEqual(4.5);
        colors.set(category, style);
        await row.locator(".entry-description").hover();
        expect(await iconStyle(icon)).toEqual(style);
        await row.click();
        await expect(page.locator(".description-input > .expense-icon")).toHaveCSS("color", style.color);
        await page.keyboard.press("Escape");
      }
      expect(new Set([...colors.values()].map((style) => style.background)).size).toBe(categories.length);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 393) await page.screenshot({ path: info.outputPath(`polish-expenses-${theme}.png`) });

      await nav.getByRole("button", { name: "Search", exact: true }).click();
      await page.getByRole("searchbox").fill("Coffee date");
      expect(await iconStyle(page.locator(".entry-icon"))).toEqual(colors.get("coffee"));
      await nav.getByRole("button", { name: "To-dos", exact: true }).click();
      expect(await iconStyle(page.locator(".entry-icon"))).toEqual(colors.get("pharmacy"));
      await nav.getByRole("button", { name: "Statistics", exact: true }).click();
      for (const [, category] of categories) {
        const icon = page.locator(`.statistics-category-icon[data-category="${category}"]`);
        expect(await iconStyle(icon)).toEqual(colors.get(category));
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }

  await nav.getByRole("button", { name: "Expenses", exact: true }).click();
  await pay(page, "30");
  await expect(page.locator(".balance-amount")).toContainText("0.00");
  for (const width of [320, 393, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      await expect(page.locator(".settled-note")).toBeVisible();
      const card = await page.locator(".balance-card").boundingBox();
      const button = await page.getByRole("button", { name: "Settle up", exact: true }).boundingBox();
      expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 393) await page.screenshot({ path: info.outputPath(`polish-settled-${theme}.png`) });
    }
  }
});

test("German local-save and settled copy follows the device language", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".balance-card")).toContainText("Noch keine gemeinsamen Ausgaben");
  await page.getByRole("button", { name: "Ausgabe hinzufügen", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Beschreibung", { exact: true }).fill("Kaffee");
  await dialog.getByRole("textbox", { name: "Betrag in EUR" }).fill("12");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".save-feedback")).toHaveText("Ausgabe auf diesem Gerät gespeichert");
  await page.getByRole("button", { name: "Ausgleichen", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Betrag in EUR" }).fill("6");
  await dialog.getByRole("group", { name: "Bezahlt von" }).getByRole("radio").nth(1).check();
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".save-feedback")).toHaveText("Zahlung auf diesem Gerät gespeichert");
  await expect(page.locator(".settled-mark")).toHaveClass(/celebrate/);
  await expect(page.locator(".settled-note")).toHaveText("Gut gemacht, ihr zwei.");
});
