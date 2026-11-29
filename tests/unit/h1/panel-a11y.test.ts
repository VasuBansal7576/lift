import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, expect as pw, type Browser, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

// A 1×1 PNG, so the image has real pixels without any network access.
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

let browser: Browser;
let context: BrowserContext;
let page: Page;
let bundle: string;

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Harness</title></head>
<body>
<main>
  <h1>Northline Market checkout</h1>
  <p>Review your order before you pay.</p>
  <img id="product" alt="Brown leather sole, left foot" src="${PIXEL}" width="200" height="120">
  <button id="opener" type="button">Open panel</button>
</main>
</body></html>`;

beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./panel-harness.ts", import.meta.url))],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    logLevel: "silent",
  });
  bundle = result.outputFiles[0].text;
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext();
  page = await context.newPage();
  await page.setContent(PAGE);
  await page.addScriptTag({ content: bundle });
}, 60_000);

afterAll(async () => {
  await context?.close();
  await browser?.close();
});

async function reset() {
  await page.evaluate(() => {
    document.querySelectorAll("[data-lift-passport-ui]").forEach((el) => el.remove());
    (document.getElementById("opener") as HTMLButtonElement).focus();
  });
}

describe("quick panel accessibility", () => {
  it("has zero axe violations (WCAG 2.2 A/AA and best practice)", async () => {
    await reset();
    await page.evaluate(() => (window as any).liftH1.openQuickPanel({
      doc: document,
      active: () => ({}),
      apply: () => {},
      speakSummary: () => false,
    }));
    const results = await new AxeBuilder({ page })
      .include("#lift-passport-quick-panel")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    // Proof that axe actually scanned the panel, not an empty context.
    expect(results.passes.some((r) => r.nodes.some((n) => n.target.join(" ").includes("lift-passport-quick-panel")))).toBe(true);
  });

  it("names the five actions exactly and exposes them as a labelled group", async () => {
    await reset();
    await page.evaluate(() => (window as any).liftH1.openQuickPanel({
      doc: document, active: () => ({}), apply: () => {}, speakSummary: () => false,
    }));
    const dialog = page.getByRole("dialog", { name: "What’s hard right now?" });
    await pw(dialog).toBeVisible();
    for (const name of ["Read it to me", "Calmer", "Bigger", "Simpler", "Help me fill this"])
      await pw(dialog.getByRole("button", { name, exact: true })).toBeVisible();
    await pw(dialog.getByRole("group", { name: "What would help" })).toBeVisible();
  });

  it("traps Tab inside the dialog and closes on Escape, restoring focus to the opener", async () => {
    await reset();
    await page.evaluate(() => (window as any).liftH1.openQuickPanel({
      doc: document, active: () => ({}), apply: () => {}, speakSummary: () => false,
    }));
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => {
        const host = document.getElementById("lift-passport-quick-panel")!;
        return host.shadowRoot!.activeElement !== null && document.activeElement === host;
      });
      expect(inside).toBe(true);
    }
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => !!document.getElementById("lift-passport-quick-panel"))).toBe(false);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("opener");
  });

  it("applies the chosen L3 response through the injected controller and announces it", async () => {
    await reset();
    await page.evaluate(() => {
      (window as any).__applied = [];
      (window as any).liftH1.openQuickPanel({
        doc: document,
        active: () => ({}),
        apply: (s: unknown) => (window as any).__applied.push(s),
        speakSummary: () => false,
      });
    });
    const dialog = page.getByRole("dialog", { name: "What’s hard right now?" });
    await dialog.getByRole("button", { name: "Calmer", exact: true }).click();
    expect(await page.evaluate(() => (window as any).__applied)).toEqual([{ overload: true }]);
    await pw(dialog.getByRole("status")).toContainText("Calmer applied");
    await page.keyboard.press("Escape");
  });
});

describe("ask-this-image dialog accessibility", () => {
  it("opens for the focused image with a labelled question field and zero axe violations", async () => {
    await reset();
    await page.evaluate(() => (document.getElementById("product") as HTMLImageElement).setAttribute("tabindex", "0"));
    await page.focus("#product");
    await page.evaluate(() => (window as any).liftH1.openAskImage({
      doc: document,
      send: async () => ({ ok: true, answer: "A brown shoe sole." }),
      speak: () => false,
    }));
    const dialog = page.getByRole("dialog", { name: "Ask about this image" });
    await pw(dialog.getByLabel("Your question about this image")).toBeVisible();
    await pw(dialog.getByRole("group", { name: "Quick questions" })).toBeVisible();
    for (const name of ["Describe it", "What text is in it?", "What colour is it?"])
      await pw(dialog.getByRole("button", { name, exact: true })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include("#lift-passport-ask-image")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    expect(results.passes.length).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
  });

  it("announces the prefixed answer in a live region and speaks it", async () => {
    await reset();
    await page.evaluate(() => {
      (window as any).__spoken = [];
      (document.getElementById("product") as HTMLImageElement).setAttribute("tabindex", "0");
    });
    await page.focus("#product");
    await page.evaluate(() => (window as any).liftH1.openAskImage({
      doc: document,
      send: async () => ({ ok: true, answer: "A brown shoe sole." }),
      speak: (t: string) => { (window as any).__spoken.push(t); return true; },
    }));
    const dialog = page.getByRole("dialog", { name: "Ask about this image" });
    await dialog.getByRole("button", { name: "Describe it", exact: true }).click();
    const expected = "AI description, may be wrong: A brown shoe sole.";
    await pw(dialog.getByRole("status")).toHaveText(expected);
    expect(await page.evaluate(() => (window as any).__spoken)).toEqual([expected]);
    await page.keyboard.press("Escape");
  });

  it("explains plainly when no image is focused or hovered, and offers only Close", async () => {
    await reset();
    await page.evaluate(() => {
      (document.getElementById("opener") as HTMLButtonElement).focus();
      (window as any).liftH1.openAskImage({
        doc: document, send: async () => ({ ok: true, answer: "x" }), speak: () => false,
      });
    });
    const dialog = page.getByRole("dialog", { name: "Ask about this image" });
    await pw(dialog).toContainText("No image is focused or under the pointer");
    await pw(dialog.getByRole("button", { name: "Close", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
  });
});
