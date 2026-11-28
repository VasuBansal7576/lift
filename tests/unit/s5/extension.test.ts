import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type BrowserContext } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { buildPassport } from "../../../passport/build.mjs";
let context: BrowserContext, server: Server, origin: string, dir: string;
const requests: string[] = [];
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "lift-passport-test-"));
  const extension = join(dir, "extension");
  await buildPassport(extension);
  server = createServer((req, res) => {
    requests.push(req.method + " " + req.url);
    if (req.url === "/strict")
      res.setHeader(
        "Content-Security-Policy",
        "script-src 'self'; style-src 'self'",
      );
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<!doctype html><html lang="en"><head><title>Article</title><script>window.__observerAtOrigin=window.__liftActivation?.early===true;window.addEventListener("click",()=>{});</script></head><body><main><h1>Instructions</h1><p>Purchase supplies prior to your journey. Assistance is available.</p><p>Email address</p><input type="email" id="field"><button title="Open details"></button></main></body></html>',
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as any).port}`;
  context = await chromium.launchPersistentContext(join(dir, "profile"), {
    channel: "chromium",
    headless: true,
    args: [
      `--load-extension=${extension}`,
      `--disable-extensions-except=${extension}`,
    ],
  });
}, 20000);
afterAll(async () => {
  await context?.close();
  if (server) await new Promise<void>((r) => server.close(() => r()));
  if (dir) rmSync(dir, { recursive: true, force: true });
});
describe("packaged MV3 extension", () => {
  it("repairs local evidence, persists only local needs, offers reading aid and undoes its transaction", async () => {
    const worker =
        context.serviceWorkers()[0] ||
        (await context.waitForEvent("serviceworker")),
      id = new URL(worker.url()).host;
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/popup.html`);
    await page.getByRole("status").filter({ hasText: "Saved only" }).waitFor();
    await page
      .getByLabel("Plain-language reading aid", { exact: true })
      .check();
    await page
      .getByRole("button", { name: "Save on this device", exact: true })
      .click();
    await page.goto(origin);
    const undo = page.getByRole("button", {
      name: "Undo Passport for this page",
      exact: true,
    });
    await undo.waitFor();
    expect(
      await page.getByLabel("Email address", { exact: true }).count(),
    ).toBe(1);
    expect(
      await page
        .getByRole("region", { name: "Page adaptations", exact: true })
        .innerText(),
    ).toContain("Buy supplies before your journey. Help is available.");
    const saved = await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.get(null),
    );
    expect(Object.keys(saved)).toEqual(["preferences"]);
    expect(saved.preferences.shareSessionTraits).toBe(false);
    expect(requests.every((r) => r.startsWith("GET "))).toBe(true);
    await undo.click();
    expect(
      await page.getByLabel("Email address", { exact: true }).count(),
    ).toBe(0);
    await page.close();
  }, 15000);
  it("observes origin handlers in MAIN world before the first origin script", async () => {
    const page = await context.newPage();
    try {
      await page.goto(origin);
      expect(await page.evaluate(() => ({ early: (window as any).__observerAtOrigin, click: (window as any).__liftActivation?.has(window, "click") }))).toEqual({ early: true, click: true });
    } finally { await page.close(); }
  });
  it("honours a real restrictive page CSP and leaves the missing field label untouched", async () => {
    const page = await context.newPage();
    await page.goto(origin + "/strict");
    await page.waitForTimeout(2000);
    expect(
      await page
        .getByRole("button", {
          name: "Undo Passport for this page",
          exact: true,
        })
        .count(),
    ).toBe(0);
    expect(
      await page.getByLabel("Email address", { exact: true }).count(),
    ).toBe(0);
    await page.close();
  }, 10000);
});
