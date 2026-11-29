/**
 * H1 end-to-end: the unpacked passport extension, a local fixture, and the real local
 * qwen2.5vl:3b vision model on 127.0.0.1:4148 (start it first; this test never contacts anything else).
 *
 * Fixture ports (H1 range 4380–4399): page 4382, cross-origin image host 4383.
 */
import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createServer, type Server } from "node:http";
import { deflateSync } from "node:zlib";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPassport } from "../../passport/build.mjs";

const PAGE_PORT = 4382;
const IMAGE_PORT = 4383;

/** A 96×64 solid red PNG (built here so the test needs no network). */
function redPng(width = 96, height = 64): Buffer {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = 220;
    row[2 + x * 3] = 30;
    row[3 + x * 3] = 30;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(buf: Buffer): number {
  let c: number;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return crc ^ 0xffffffff;
}

const PAGE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>H1 fixture</title></head>
<body>
<main>
  <h1>Northline Market fixture</h1>
  <p>Pick a swatch, then review your order.</p>
  <a href="#swatch"><img id="remote" tabindex="0" alt="Red swatch" src="http://127.0.0.1:${IMAGE_PORT}/red.png" width="96" height="64"></a>
  <button id="opener" type="button">Open details</button>
  <form>
    <fieldset><legend>Address</legend><label>Street <input name="street" required></label></fieldset>
    <fieldset><legend>Payment</legend><label>Card <input name="card" required></label></fieldset>
    <button type="submit">Place order</button>
  </form>
</main>
</body></html>`;

let pageServer: Server;
let imageServer: Server;
let context: BrowserContext;
let page: Page;
let workDir: string;
let extensionId: string;

test.beforeAll(async () => {
  workDir = mkdtempSync(join(tmpdir(), "lift-h1-e2e-"));
  const extension = join(workDir, "extension");
  await buildPassport(extension);
  const png = redPng();
  imageServer = createServer((req, res) => {
    // No CORS header on purpose: the canvas is tainted, so the extension must fetch the image itself.
    res.setHeader("Content-Type", "image/png");
    res.end(req.url === "/red.png" ? png : "");
  });
  await new Promise<void>((r) => imageServer.listen(IMAGE_PORT, "127.0.0.1", r));
  pageServer = createServer((_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(PAGE_HTML);
  });
  await new Promise<void>((r) => pageServer.listen(PAGE_PORT, "127.0.0.1", r));
  context = await chromium.launchPersistentContext(join(workDir, "profile"), {
    channel: "chromium",
    headless: true,
    args: [`--load-extension=${extension}`, `--disable-extensions-except=${extension}`],
  });
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
  extensionId = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  await new Promise<void>((r) => (pageServer ? pageServer.close(() => r()) : r()));
  await new Promise<void>((r) => (imageServer ? imageServer.close(() => r()) : r()));
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

test.beforeEach(async () => {
  page = await context.newPage();
  await page.goto(`http://127.0.0.1:${PAGE_PORT}/`);
  await page.waitForLoadState("load");
});

test.afterEach(async () => {
  await page?.close();
});

test("Alt+I asks the local model about a cross-origin image and announces the prefixed answer", async () => {
  await page.locator("#remote").focus();
  await page.keyboard.press("Alt+KeyI");

  const dialog = page.getByRole("dialog", { name: "Ask about this image" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Your question about this image")).toBeFocused();

  await dialog.getByRole("button", { name: "Describe it", exact: true }).click();
  const status = dialog.getByRole("status");
  // The first call loads the model, so allow time for it.
  await expect(status).toContainText("AI description, may be wrong:", { timeout: 180_000 });
  const answer = (await status.textContent()) ?? "";
  expect(answer.startsWith("AI description, may be wrong: ")).toBe(true);
  expect(answer.length).toBeGreaterThan("AI description, may be wrong: ".length);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#remote")).toBeFocused();
});

test("Alt+I says plainly when no image is focused or hovered", async () => {
  await page.locator("#opener").focus();
  await page.keyboard.press("Alt+KeyI");
  const dialog = page.getByRole("dialog", { name: "Ask about this image" });
  await expect(dialog).toContainText("No image is focused or under the pointer");
  await page.keyboard.press("Escape");
});

test("Alt+L opens the quick panel, applies a response, passes axe, and restores focus", async () => {
  await page.locator("#opener").focus();
  await page.keyboard.press("Alt+KeyL");

  const panel = page.getByRole("dialog", { name: "What’s hard right now?" });
  await expect(panel).toBeVisible();
  for (const name of ["Read it to me", "Calmer", "Bigger", "Simpler", "Help me fill this"])
    await expect(panel.getByRole("button", { name, exact: true })).toBeVisible();

  const axe = await new AxeBuilder({ page })
    .include("#lift-passport-quick-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await panel.getByRole("button", { name: "Calmer", exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Calmer applied");
  expect(await page.evaluate(() => document.documentElement.hasAttribute("data-lift-l3-overload"))).toBe(true);

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.locator("#opener")).toBeFocused();

  // Undo restores the page through the existing banner control.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.hasAttribute("data-lift-l3-overload"))).toBe(false);
});

test("the extension's own page is unaffected and the worker id matches the loaded extension", async () => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.getByRole("status").filter({ hasText: "Saved only" })).toBeVisible();
  await popup.close();
});
