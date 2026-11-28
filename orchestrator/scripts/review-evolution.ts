/** Record the real saved run in the first-party evidence UI. Clearly labelled as a review, not a live rerun. */
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { EventLog } from "../src/log.ts";
import { startUiServer } from "../src/ui-server.ts";
function arg(name: string) {
  const i = process.argv.indexOf(name);
  if (i < 0) throw new Error(`${name} required`);
  return process.argv[i + 1];
}
async function main() {
  const state = JSON.parse(readFileSync(arg("--state"), "utf8"));
  const out = resolve(arg("--out"));
  mkdirSync(out, { recursive: true });
  const log = new EventLog(false, state.events ?? []);
  log.phase = state.phase;
  log.snapshot = { ...state, review: true };
  const ui = await startUiServer(log, 4167, {
    screenshotRoot: arg("--screenshots"),
  });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    recordVideo: { dir: out, size: { width: 1600, height: 1000 } },
  });
  const page = await context.newPage();
  try {
    await page.goto(ui.url);
    await page.locator("#variants tr").first().waitFor();
    await page.screenshot({
      path: resolve(out, "summary.png"),
      fullPage: true,
    });
    await page.locator("#population-section").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await page
      .locator("#population-section")
      .screenshot({ path: resolve(out, "population-grid.png") });
    await page.locator("#lineage").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: resolve(out, "lineage.png"),
      fullPage: true,
    });
    await page.locator("#variants").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: resolve(out, "gate.png") });
  } finally {
    await context.close();
    await browser.close();
    await ui.close();
  }
}
main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
