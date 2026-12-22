import { expect, test, type Page } from "./fixtures";
import { closeSync, expectSyncBackdrop, openSync } from "./helpers";

async function expectTheme(page: Page, theme: "light" | "dark") {
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
  await expect(page.locator("html")).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 37, 36)" : "rgb(255, 255, 255)");
  await expect(page.locator("body")).toHaveCSS("background-color", theme === "dark" ? "rgb(20, 27, 25)" : "rgb(242, 244, 243)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", theme === "dark" ? "#1c2524" : "#ffffff");
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute("content", "black-translucent");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
}

test("iOS Home Screen content scrolls through the notch while the open sync menu stays anchored", async ({ page, browserName }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  const header = page.locator(".topbar");
  const cdp = browserName === "chromium" ? await page.context().newCDPSession(page) : undefined;
  // WebKit has no safe-area override. Exercise the same padding-only resize.
  const setInset = async (top: number) => {
    if (cdp) await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top } });
    else await header.evaluate((element, top) => { element.style.paddingTop = `${top}px`; }, top);
    await expect(header).toHaveCSS("padding-top", `${top}px`);
  };
  await setInset(59);
  expect(await page.locator(".sync-pill").evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(59);
  const title = page.locator("#settings-household-title");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expectTheme(page, theme);
    await title.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 20));
    await expect(header).not.toBeInViewport();
    expect(await title.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(rect.left + 5, 25));
    })).toBe(true);
  }
  await setInset(44);
  await page.evaluate(() => window.scrollTo(0, 0));
  await openSync(page);
  await expectSyncBackdrop(page);
  await page.evaluate(() => window.scrollBy(0, 160));
  await setInset(59);
  expect(await header.evaluate((el) => el.getBoundingClientRect().top)).toBe(0);
  await expectSyncBackdrop(page);
  await closeSync(page);
  await expect(header).not.toBeInViewport();
});

for (const initial of ["light", "dark"] as const) {
  const opposite = initial === "light" ? "dark" : "light";

  test(`system theme follows live changes starting in ${initial} without losing form input`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: initial });
    await page.goto("/");
    await expectTheme(page, initial);
    await page.getByRole("button", { name: "Ausgabe hinzufügen", exact: true }).click();
    const description = page.getByRole("textbox", { name: "Beschreibung", exact: true });
    await description.fill("Theme change regression");

    for (const theme of [opposite, initial] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expectTheme(page, theme);
      await expect(description).toHaveValue("Theme change regression");
      await expect(description).toBeFocused();
    }
  });

  test(`explicit ${initial} override ignores system theme changes`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: opposite });
    await page.goto(`/?scoutTheme=${initial}`);
    await expectTheme(page, initial);
    for (const theme of [initial, opposite] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expectTheme(page, initial);
    }
  });
}

test("invalid theme override still follows system changes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/?scoutTheme=invalid");
  await expectTheme(page, "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectTheme(page, "dark");
});

test("installed app shell uses the dark surface behind Android system navigation", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expectTheme(page, "dark");
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifestUrl).toBeTruthy();
  const response = await page.request.get(manifestUrl!);
  expect(response.ok()).toBe(true);
  const surface = await page.locator("html").evaluate((element) =>
    getComputedStyle(element).getPropertyValue("--cp-surface").trim()
  );
  expect(await response.json()).toMatchObject({
    display: "standalone",
    background_color: surface,
    theme_color: surface
  });
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "light");
});

test("installed-app manifest checks receive new colors without activating a new service worker", async ({ page, publishManifestUpdate }) => {
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const controller = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
  const fetchManifest = () => page.evaluate(async () => {
    const response = await fetch("/manifest.webmanifest", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`);
    return response.json();
  });
  expect(await fetchManifest()).toMatchObject({ background_color: "#1c2524", theme_color: "#1c2524" });
  publishManifestUpdate();
  expect(await fetchManifest()).toMatchObject({ background_color: "#102030", theme_color: "#102030" });
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(controller);
});

test("system theme follows changes after an offline PWA reload", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    await expect(page.getByRole("heading", { name: /^Ausgaben/, level: 1 })).toBeVisible();
    await expectTheme(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expectTheme(page, "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expectTheme(page, "dark");
  } finally {
    await context.setOffline(false);
  }
});
