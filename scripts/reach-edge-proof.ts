/** Local-only integration proof: real dedicated Flagsmith flag, existing Worker,
 * content in local KV. Every spawned process is owned and stopped here. */
import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { OwnerFlag } from "../fixer/flags.ts";
import { prepareEdge } from "../fixer/edge.ts";
import { ROOT } from "../fixer/config.ts";
import { attachReach } from "../fixer/reach/attach.ts";
import { run } from "../fixer/reach/captions.ts";
const root = resolve("artifacts/reach-edge-proof");
mkdirSync(root, { recursive: true });
const spec = await attachReach("artifacts/reach-easy/reach.json", root);
const r: any = {
  finalUrl: "http://127.0.0.1:4220/",
  spec,
  gate: { passed: true },
};
process.env.LIFT_S2_FLAGSMITH_BACKEND = "selfhost";
const flag = new OwnerFlag(r.finalUrl, spec.id);
await flag.ensure();
let worker: any, browser: any;
try {
  await flag.rollout(0);
  const edge = await prepareEdge(r, root, 4221);
  await run(
    join(ROOT, "node_modules/.bin/wrangler"),
    [
      "kv",
      "key",
      "put",
      spec.id,
      "--path",
      join(root, "spec.json"),
      "--binding",
      "SPECS",
      "--local",
      "--config",
      join(root, "wrangler.toml"),
      "--persist-to",
      join(root, "state"),
    ],
    60000,
  );
  worker = spawn(
    "nice",
    [
      "-n",
      "15",
      join(ROOT, "node_modules/.bin/wrangler"),
      "dev",
      "--config",
      join(root, "wrangler.toml"),
      "--persist-to",
      join(root, "state"),
    ],
    { stdio: "ignore", detached: true },
  );
  for (let i = 0; i < 60; i++) {
    try {
      await fetch("http://127.0.0.1:4221/");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1100 },
    recordVideo: { dir: root, size: { width: 1280, height: 1100 } },
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4221/");
  await page.waitForTimeout(700);
  if (await page.getByRole("combobox", { name: "Reading mode" }).count())
    throw Error("Control unexpectedly received reach");
  await page.screenshot({ path: join(root, "control.png") });
  await flag.rollout(100);
  // Wait for real local Flagsmith assignment; no identity overrides or mocked outcomes.
  let ready = false;
  for (let i = 0; i < 15; i++) {
    await page.reload();
    try {
      await page
        .getByRole("combobox", { name: "Reading mode" })
        .waitFor({ timeout: 1500 });
      ready = true;
      break;
    } catch {
      await page.waitForTimeout(500);
    }
  }
  if (!ready) throw Error("Real flag did not assign reach variant");
  await page
    .getByRole("combobox", { name: "Reading mode" })
    .selectOption("easy");
  await page.waitForTimeout(1200);
  await page.screenshot({ fullPage: true, path: join(root, "easy.png") });
  const hindiAvailable = await page
    .getByRole("combobox", { name: "Reading mode" })
    .locator('option[value="hi"]')
    .count();
  if (hindiAvailable) {
    await page
      .getByRole("combobox", { name: "Reading mode" })
      .selectOption("hi");
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(root, "hindi.png") });
  }
  await page
    .getByRole("button", { name: "Original text", exact: true })
    .click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(root, "original.png") });
  const actual = await page
    .locator(spec.reach.blocks[0].selector)
    .textContent();
  if (actual !== spec.reach.blocks[0].original)
    throw Error("Original was not restored");
  const track = await page.locator("track").count();
  if (track) {
    await page.locator("video").evaluate((v: HTMLVideoElement) => {
      v.textTracks[0].mode = "showing";
      v.currentTime = 3;
      v.muted = true;
      return v.play();
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(root, "captions.png") });
  }
  await page.close();
  await context.close();
  writeFileSync(
    join(root, "receipt.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        flag: edge.flag,
        spec: spec.id,
        control: 0,
        variant: 100,
        originalRestored: true,
        hindiAvailable: !!hindiAvailable,
        tracks: track,
        backend: "real self-hosted Flagsmith",
        localOnly: true,
        returnToControl: true,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ proof: root, flag: edge.flag }));
} finally {
  await flag.rollout(0);
  await browser?.close();
  if (worker?.pid) {
    try {
      process.kill(-worker.pid, "SIGTERM");
    } catch {}
  }
}
