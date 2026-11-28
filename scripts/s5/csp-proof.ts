import { chromium } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "s5-csp-")),
  extension = resolve("dist/passport");
const context = await chromium.launchPersistentContext(dir, {
  channel: "chromium",
  headless: true,
  args: [
    `--load-extension=${extension}`,
    `--disable-extensions-except=${extension}`,
  ],
});
try {
  const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker")),
    id = new URL(worker.url()).host;
  const page = await context.newPage();
  await page.goto("https://github.com/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 400, height: 1000 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup
    .getByText(
      "Site CSP blocked packaged script injection. No repairs applied; original page retained.",
      { exact: true },
    )
    .waitFor();
  await popup.screenshot({
    path: "/Users/vasu/Desktop/lift-ops/proofs/s5/passport-csp-popup.png",
    fullPage: true,
  });
  console.log("Captured actual popup CSP status for the unchanged GitHub tab.");
} finally {
  await context.close();
  rmSync(dir, { recursive: true, force: true });
}
