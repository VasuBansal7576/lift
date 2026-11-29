/**
 * H1 proof capture: real packaged extension, real local qwen2.5vl:3b, two pages:
 *   1. the demo shop (Northline Market checkout, sites/checkout) with a labelled test image injected
 *      into its DOM, because the shop has no images of its own;
 *   2. one real public page (Wikipedia, Golden Gate Bridge) with its real cross-origin infobox image.
 *
 * Writes screenshots and one Playwright video per page into --out, plus a timestamp log.
 *   npx tsx scripts/h1/proof.ts --out <dir> --image <jpeg> --stamp-image <jpeg> --shop-url http://127.0.0.1:4384/checkout/
 */
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildPassport } from "../../passport/build.mjs";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
  return process.argv[i + 1];
}

const out = resolve(arg("out"));
const imagePath = resolve(arg("image"));
const stampPath = resolve(arg("stamp-image"));
const shopUrl = arg("shop-url");
const publicUrl = "https://en.wikipedia.org/wiki/Golden_Gate_Bridge";
mkdirSync(out, { recursive: true });
const log: { at: string; step: string; detail?: string }[] = [];
const stamp = (step: string, detail?: string) => {
  log.push({ at: new Date().toISOString(), step, detail });
  console.error(`${new Date().toISOString()} ${step}${detail ? " | " + detail : ""}`);
};

const workDir = mkdtempSync(join(tmpdir(), "lift-h1-proof-"));
const extension = join(workDir, "extension");
await buildPassport(extension);

async function session(name: string): Promise<{ context: BrowserContext; page: Page; videoDir: string }> {
  const videoDir = join(out, `video-${name}`);
  mkdirSync(videoDir, { recursive: true });
  const context = await chromium.launchPersistentContext(join(workDir, `profile-${name}`), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1100, height: 760 },
    recordVideo: { dir: videoDir, size: { width: 1100, height: 760 } },
    args: [`--load-extension=${extension}`, `--disable-extensions-except=${extension}`],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  return { context, page, videoDir };
}

async function shot(page: Page, file: string) {
  await page.screenshot({ path: join(out, file), animations: "disabled" });
  stamp("screenshot", file);
}

// ---------- 1. demo shop ----------
{
  const { context, page } = await session("demo-shop");
  try {
    await page.goto(shopUrl);
    await page.waitForLoadState("load");
    stamp("open demo shop", shopUrl);
    const dataUrl = "data:image/jpeg;base64," + readFileSync(imagePath).toString("base64");
    await page.evaluate((src) => {
      const img = document.createElement("img");
      img.id = "demo-product";
      img.alt = "Red and white stop sign (test image added to the demo page)";
      img.src = src;
      img.width = 220;
      img.height = 220;
      img.tabIndex = 0;
      img.style.cssText = "display:block;margin:12px 0;border:1px solid #888";
      document.querySelector("main, body")!.prepend(img);
    }, dataUrl);
    await page.locator("#demo-product").focus();
    await shot(page, "demo-01-image-focused.png");

    await page.keyboard.press("Alt+KeyI");
    stamp("Alt+I pressed on demo shop");
    const ask = page.getByRole("dialog", { name: "Ask about this image" });
    await ask.getByRole("button", { name: "Describe it", exact: true }).click();
    stamp("clicked quick question Describe it");
    await shot(page, "demo-02-ask-dialog-waiting.png");
    await ask.getByRole("status").filter({ hasText: "AI description, may be wrong:" }).waitFor({ timeout: 180_000 });
    await ask.getByRole("button", { name: "What colour is it?", exact: true }).click();
    stamp("clicked quick question What colour is it? (model plain prompt + pixel check)");
    await ask.getByRole("status").filter({ hasText: "Pixel check:" }).waitFor({ timeout: 180_000 });
    stamp("colour answer announced", (await ask.getByRole("status").textContent()) ?? "");
    await shot(page, "demo-02b-colour-with-pixel-check.png");
    const answer = await ask.getByRole("status").textContent();
    stamp("answer announced", answer ?? "");
    await shot(page, "demo-03-ask-answer.png");
    await page.keyboard.press("Escape");
    stamp("Esc closed ask dialog; focus", await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || ""));

    await page.keyboard.press("Alt+KeyL");
    stamp("Alt+L pressed on demo shop");
    const panel = page.getByRole("dialog", { name: "What’s hard right now?" });
    await panel.waitFor();
    await shot(page, "demo-04-quick-panel.png");
    await panel.getByRole("button", { name: "Calmer", exact: true }).click();
    stamp("clicked Calmer", "data-lift-l3-overload=" + (await page.evaluate(() => document.documentElement.hasAttribute("data-lift-l3-overload"))));
    await shot(page, "demo-05-calmer-applied.png");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    stamp("Undo clicked");
    await shot(page, "demo-06-after-undo.png");

    // Real disagreement case (stored offline as image 20): sepia postage stamp that the model calls black and white.
    await page.reload();
    await page.waitForLoadState("load");
    const stampData = "data:image/jpeg;base64," + readFileSync(stampPath).toString("base64");
    await page.evaluate((src) => {
      const img = document.createElement("img");
      img.id = "demo-stamp";
      img.alt = "Sepia postage stamp (test image added to the demo page)";
      img.src = src;
      img.width = 220;
      img.height = 260;
      img.tabIndex = 0;
      img.style.cssText = "display:block;margin:12px 0;border:1px solid #888";
      document.querySelector("main, body")!.prepend(img);
    }, stampData);
    await page.locator("#demo-stamp").focus();
    await page.keyboard.press("Alt+KeyI");
    const stampAsk = page.getByRole("dialog", { name: "Ask about this image" });
    await stampAsk.getByRole("button", { name: "What colour is it?", exact: true }).click();
    stamp("stamp: clicked What colour is it?");
    await stampAsk.getByRole("status").filter({ hasText: "Pixel check:" }).waitFor({ timeout: 180_000 });
    await page.waitForTimeout(300);
    const stampText = (await stampAsk.getByRole("status").textContent()) ?? "";
    stamp("stamp answer", stampText);
    stamp("stamp disagreement caution shown", String(stampText.includes("These disagree")));
    await shot(page, "demo-07-disagreement-stamp.png");
    await page.keyboard.press("Escape");
  } finally {
    await context.close();
  }
}

// ---------- 2. real public page ----------
{
  const { context, page } = await session("public-page");
  try {
    await page.goto(publicUrl, { waitUntil: "load", timeout: 90_000 });
    stamp("open real public page", publicUrl);
    const image = page.locator(".infobox img, figure img").first();
    await image.waitFor({ timeout: 30_000 });
    await image.scrollIntoViewIfNeeded();
    await image.hover();
    stamp("hovered real page image", await image.getAttribute("src").then((s) => (s ?? "").split("?")[0].slice(0, 160)));
    await shot(page, "public-01-image-hovered.png");

    await page.keyboard.press("Alt+KeyI");
    stamp("Alt+I pressed on public page");
    const ask = page.getByRole("dialog", { name: "Ask about this image" });
    await ask.getByRole("textbox", { name: "Your question about this image" }).fill("What colour is the bridge?");
    await ask.getByRole("button", { name: "Ask", exact: true }).click();
    stamp("submitted typed question", "What colour is the bridge?");
    await ask.getByRole("status").filter({ hasText: /AI description, may be wrong:|Pixel check:|could not|not running|unexpected|no answer|took too long|added questions/ }).waitFor({ timeout: 180_000 });
    const answer = await ask.getByRole("status").textContent();
    stamp("answer or error announced", answer ?? "");
    await shot(page, "public-02-ask-answer.png");
    await page.keyboard.press("Escape");

    await page.keyboard.press("Alt+KeyL");
    const panel = page.getByRole("dialog", { name: "What’s hard right now?" });
    await panel.waitFor();
    await panel.getByRole("button", { name: "Simpler", exact: true }).click();
    stamp("clicked Simpler on public page");
    await shot(page, "public-03-simpler-applied.png");
    await page.keyboard.press("Escape");
  } finally {
    await context.close();
  }
}

writeFileSync(join(out, "timestamps.json"), JSON.stringify(log, null, 2) + "\n");
const videos = readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith(".webm"));
stamp("videos", videos.join(", "));
rmSync(workDir, { recursive: true, force: true });
