import { expect, test, type Page } from "@playwright/test";
import { ARTICLE, AUDIOBOOK, BOOK } from "./seed";

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors, "errors in the page").toEqual([]));

const shift = (page: Page) => page.evaluate(() => (document.querySelector(".paged") as HTMLElement | null)?.style.translate ?? "");
async function nextPage(page: Page) {
  const box = await page.locator(".paged").first().evaluate((e) => {
    const r = e.parentElement!.getBoundingClientRect();
    return { x: r.left + r.width * 0.85, y: r.top + r.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(500);
}
async function openBook(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Library" }).click();
  await page.getByRole("button", { name: new RegExp(`^${BOOK.title}`) }).first().click();
  await expect(page.locator(".paged p").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
}
/** The bar along the bottom, brought up if it has stepped aside. */
async function barUp(page: Page) {
  const bar = page.getByRole("navigation", { name: "Reading" });
  if (/translate-y-full/.test((await bar.getAttribute("class")) ?? "")) await showControls(page);
  await expect(bar).not.toHaveClass(/translate-y-full/);
  return bar;
}
async function showControls(page: Page) {
  await page.mouse.click(195, 420);
  await page.waitForTimeout(400);
}

test("home opens with the queue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(ARTICLE.title)).toBeVisible();
  await expect(page.getByText(BOOK.title)).toHaveCount(0); // books stay out of the queue
});

test("a page turn moves one page", async ({ page }) => {
  await openBook(page);
  const start = await shift(page);
  await nextPage(page);
  expect(await shift(page)).not.toBe(start);
});

test("the page holds through the text sheet and a rotation", async ({ page }) => {
  await openBook(page);
  for (let i = 0; i < 4; i++) await nextPage(page);
  const at = await shift(page);
  await showControls(page);
  await page.getByRole("button", { name: "More" }).first().click();
  await page.getByRole("menuitem", { name: "Text and theme" }).or(page.getByRole("button", { name: "Text and theme" })).first().click();
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  expect(await shift(page)).toBe(at);
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForTimeout(800);
  await page.setViewportSize({ width: 393, height: 659 });
  await page.waitForTimeout(800);
  expect(await shift(page)).toBe(at);
});

test("the speed reader starts on this page and closes back to it", async ({ page }) => {
  await openBook(page);
  for (let i = 0; i < 3; i++) await nextPage(page);
  const at = await shift(page);
  await showControls(page);
  await page.getByRole("button", { name: "Speed read" }).click({ force: true });
  await page.waitForTimeout(800);
  await expect(page.getByText(/Paragraph 1\d\d\b/).first()).toBeVisible(); // not the opening paragraph
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  expect(await shift(page)).toBe(at);
});

test("a book reopens on the same page", async ({ page }) => {
  await openBook(page);
  for (let i = 0; i < 5; i++) await nextPage(page);
  const at = await shift(page);
  await page.waitForTimeout(1500); // the place is saved after a pause
  await openBook(page);
  expect(await shift(page)).toBe(at);
});

test("an article reopens where you left it", async ({ page }) => {
  await page.goto("/");
  await page.getByText(ARTICLE.title).click();
  await expect(page.getByText("Paragraph 0.")).toBeVisible();
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(1500);
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(2000);
  await page.reload();
  await expect(page.getByText("Paragraph 0.")).toBeAttached();
  await page.waitForTimeout(1500);
  expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(300);
});

test("tapping the page hides the top bar too, without moving the page", async ({ page }) => {
  await openBook(page);
  await nextPage(page);
  const at = await shift(page);
  const top = page.getByRole("button", { name: "Library" }).first();
  await page.mouse.click(195, 420);
  await page.waitForTimeout(400);
  const shown = await top.evaluate((el) => getComputedStyle(el.closest("nav")!).opacity);
  await page.mouse.click(195, 420);
  await page.waitForTimeout(400);
  const hidden = await top.evaluate((el) => getComputedStyle(el.closest("nav")!).opacity);
  expect([shown, hidden].sort()).toEqual(["0", "1"]);
  expect(await shift(page)).toBe(at);
});

test("Listen plays the recording in the bar, and More switches to the AI voice", async ({ page }) => {
  await page.route("**/*.mp3", (r) => r.fulfill({ path: "public/silence.mp3", contentType: "audio/mpeg" }));
  await page.goto("/");
  await page.getByRole("button", { name: "Library" }).click();
  await page.getByRole("button", { name: new RegExp(`^${AUDIOBOOK.title}`) }).first().click();
  await expect(page.locator(".paged p").first()).toBeVisible({ timeout: 30_000 });
  const bar = await barUp(page);
  await bar.getByRole("button", { name: "Listen" }).click();
  // The bar is now the player, with the recording's skips.
  const player = page.getByRole("navigation", { name: "Player" });
  await expect(player.getByRole("button", { name: "Back 15 seconds" })).toBeVisible();
  await expect(player.getByRole("button", { name: "Forward 30 seconds" })).toBeVisible();
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("button", { name: /^Voice/ })).toContainText("Recording");
  await expect(page.getByRole("button", { name: /^Sleep timer/ })).toBeVisible();
  await page.getByRole("button", { name: /^Voice/ }).click();
  await expect(page.getByRole("button", { name: /^Voice/ })).toContainText("AI voice");
  await page.getByRole("button", { name: /^Stop listening/ }).click();
  await expect(bar.getByRole("button", { name: "Listen" })).toBeVisible();
});

test("the bar is symmetrical, with Listen in the middle", async ({ page }) => {
  await openBook(page);
  const bar = await barUp(page);
  const box = async (name: string) => (await bar.getByRole("button", { name, exact: true }).boundingBox())!;
  const [l, c, r] = [await box("Contents"), await box("Listen"), await box("Speed read")];
  const mid = (b: { x: number; width: number }) => b.x + b.width / 2;
  const vw = page.viewportSize()!.width;
  expect(Math.abs(mid(c) - vw / 2)).toBeLessThan(2);
  expect(Math.abs(mid(c) - mid(l) - (mid(r) - mid(c)))).toBeLessThan(2);
});

test("no text size button over a book", async ({ page }) => {
  await openBook(page);
  await showControls(page);
  await expect(page.getByRole("navigation", { name: "Reading" }).getByRole("button", { name: "Text and theme" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Reading" }).getByRole("button", { name: "Listen" })).toBeVisible();
});

test("library filters open from the search box and show when they're on", async ({ page }) => {
  await page.route("**/api/library/search**", (r) => r.fulfill({ json: { books: [{ title: "A Play", author: "Someone", gutenberg: 1 }] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: "Plays" }).click();
  await expect(page.getByRole("button", { name: "Plays" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Filters (on)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "A Play Someone" })).toBeVisible();
  await page.getByRole("button", { name: "Filters (on)" }).click();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
});

test("the same link saved twice at once is saved once", async ({ request }) => {
  const paras = Array.from({ length: 12 }, (_, i) => `<p>Paragraph ${i + 1} of a page saved twice at the same moment, long enough to count as reading.</p>`).join("");
  const html = `<html><head><title>Saved twice</title></head><body><article><h1>Saved twice</h1>${paras}</article></body></html>`;
  const send = () => request.post("/api/articles", { data: { url: `https://example.com/saved-twice-${Date.now() >> 12}`, html } });
  const [a, b] = await Promise.all([send(), send()]);
  const [ja, jb] = [await a.json(), await b.json()];
  expect(ja.id).toBeTruthy();
  expect(jb.id).toBe(ja.id);
});

test("archiving from an article closes it and offers undo", async ({ page }) => {
  await page.goto("/?a=testarticle01");
  await page.getByRole("button", { name: "More" }).first().click();
  await page.getByText("Archive", { exact: true }).click();
  await expect(page.getByText("Archived")).toBeVisible();
  await expect(page).not.toHaveURL(/a=testarticle01/);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("A long test article").first()).toBeVisible();
});

test("Contents in the bar opens the book's chapters", async ({ page }) => {
  await openBook(page);
  await (await barUp(page)).getByRole("button", { name: "Contents" }).click();
  await expect(page.getByRole("dialog", { name: "Contents" })).toBeVisible();
});

test("the Library lists highlighted reading, with Export", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Library" }).click();
  const list = page.getByRole("region", { name: "Highlights" });
  await expect(list.getByRole("link", { name: "Export" })).toHaveAttribute("href", "/api/highlights");
  await expect(list.getByRole("button").first()).toContainText(/\d+ highlights?/);
  await page.goto("/"); // the Queue (the dev badge sits over its tab)
  await expect(page.getByText(ARTICLE.title)).toBeVisible();
  await expect(page.getByText("Export all highlights as Markdown")).toHaveCount(0);
});

test("press and drag marks words without the system's selection, then highlights them", async ({ page, context }) => {
  await page.goto(`/?a=${ARTICLE.id}`);
  const p = page.locator(".prose-read p").nth(1);
  await expect(p).toBeVisible();
  await p.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = (await p.boundingBox())!;
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const y = box.y + 12;
  await touch("touchStart", box.x + 20, y);
  await page.waitForTimeout(500);
  await touch("touchMove", box.x + 120, y);
  await touch("touchMove", box.x + 200, y);
  await touch("touchEnd", box.x + 200, y);
  expect(await page.evaluate(() => window.getSelection()?.isCollapsed ?? true)).toBe(true); // no system selection
  const bar = page.locator("[data-mark-bar]");
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: /^Highlight / }).first().click();
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Highlights" })).toContainText("2"); // the seeded one and this
});

test("in a book, marked words show while dragging, and a tap lets them go without turning the page", async ({ page, context }) => {
  await openBook(page);
  const at = await shift(page);
  // A paragraph on the page showing (the book may have opened further on).
  const box = await page.evaluate(() => {
    const lines = [...document.querySelectorAll(".paged p")].flatMap((p) => {
      const range = document.createRange();
      range.selectNodeContents(p);
      return [...range.getClientRects()]; // one per line
    });
    const r = lines.find((r) => r.left >= 0 && r.right <= innerWidth && r.top > 100 && r.top < 300 && r.width > 200)!;
    return { x: r.left, y: r.top - 6 }; // y + 12 is the middle of this line
  });
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", box.x + 30, box.y + 12);
  await page.waitForTimeout(500);
  await touch("touchMove", box.x + 150, box.y + 60);
  await page.screenshot({ path: "test-results/marking.png" });
  await touch("touchEnd", box.x + 150, box.y + 60);
  await expect(page.locator("[data-mark-bar]")).toBeVisible();
  expect(await shift(page)).toBe(at); // dragging didn't turn the page
  await page.touchscreen.tap(330, 420); // a tap at the right edge would turn the page
  await expect(page.locator("[data-mark-bar]")).toHaveCount(0);
  expect(await shift(page)).toBe(at);
});
