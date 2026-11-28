import { chromium } from "@playwright/test";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { installDiagnostics } from "./preference-diagnostics.ts";
const root = "/Users/vasu/Desktop/lift-ops/proofs/s5/preferences-v2";
mkdirSync(root, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "lift-passport-v2-")),
  extension = resolve("dist/passport");
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  args: [
    `--load-extension=${extension}`,
    `--disable-extensions-except=${extension}`,
  ],
  viewport: { width: 1280, height: 900 },
  recordVideo: { dir: join(root, "raw"), size: { width: 1280, height: 900 } },
});
await context.addInitScript("globalThis.__name=fn=>fn;");
const results: any[] = [];
try {
  const worker =
    context.serviceWorkers()[0] ||
    (await context.waitForEvent("serviceworker"));
  const page = context.pages()[0] || (await context.newPage());
  for (const [name, url] of [
    [
      "books",
      "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html",
    ],
    ["python", "https://www.python.org/"],
    ["w3c", "https://www.w3.org/"],
  ]) {
    await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.set({
        preferences: { enabled: false },
      }),
    );
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    await page.evaluate(installDiagnostics);
    await page.evaluate(() => (window as any).LiftDiagnostics.position());
    const before = await page.evaluate(() =>
      (window as any).LiftDiagnostics.read("PASSPORT OFF"),
    );
    await page.screenshot({ path: join(root, `${name}-off.png`) });
    await page.waitForTimeout(3500);
    await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.set({
        preferences: {
          enabled: true,
          largerText: true,
          largerTargets: true,
          readingSupport: true,
          focusBoost: true,
          reducedMotion: true,
        },
      }),
    );
    await page
      .getByRole("button", { name: "Undo Passport for this page", exact: true })
      .waitFor({ timeout: 20000 });
    await page.evaluate(() => (window as any).LiftDiagnostics.position());
    const after = await page.evaluate(() =>
      (window as any).LiftDiagnostics.read("PASSPORT ON"),
    );
    await page.screenshot({ path: join(root, `${name}-on.png`) });
    await page.waitForTimeout(5500);
    await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.set({
        preferences: { enabled: false },
      }),
    );
    await page
      .getByRole("button", { name: "Undo Passport for this page", exact: true })
      .waitFor({ state: "hidden", timeout: 10000 });
    await page.evaluate(() => (window as any).LiftDiagnostics.position());
    const restored = await page.evaluate(() =>
      (window as any).LiftDiagnostics.read("PASSPORT OFF · RESTORED"),
    );
    await page.screenshot({ path: join(root, `${name}-restored.png`) });
    await page.waitForTimeout(3500);
    results.push({ name, before, after, restored });
    writeFileSync(
      join(root, "measurements.json"),
      JSON.stringify(results, null, 2),
    );
    console.log(JSON.stringify({ name, before, after, restored }));
    if (
      after.minFontScale < 1.249 ||
      after.letter < 0.1199 ||
      after.word < 0.1599 ||
      after.line < 1.499 ||
      after.paragraphSpacing < 1.999 ||
      after.minTargetWidth < 43.9 ||
      after.minTargetHeight < 43.9 ||
      after.focusWidth < 2 ||
      (after.focusContrast ?? 0) < 3 ||
      after.scrollWidth > 1281 ||
      after.runningAnimations ||
      after.playingAutoplay ||
      Math.abs(restored.scale - 1) > 0.001
    )
      throw new Error(
        `Measured preference acceptance failed on ${name}; retained screenshots and raw video, no success claimed`,
      );
  }
  await page.close();
  const video = await page.video()!.path();
  await context.close();
  copyFileSync(video, join(root, "passport-off-on-off.webm"));
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
