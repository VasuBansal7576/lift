import { chromium } from "@playwright/test";
import {
  mkdirSync,
  writeFileSync,
  renameSync,
  readFileSync,
  copyFileSync,
} from "node:fs";
import { join } from "node:path";
import { loadavg } from "node:os";
import { serveInstant } from "../../fixer/instant.ts";
import { loadConfig, loadSecrets } from "../../fixer/config.ts";
loadSecrets();
process.env.LIFT_LLM_CACHE = "/Users/vasu/Desktop/lift-ops/llm-cache/s11";
if (loadavg()[0] > 8)
  throw new Error("Machine load above 8; yield to renderer");
const target = process.argv[2];
if (!target) throw new Error("Pass one public URL to record");
const slug = new URL(target).hostname;
const base = "/Users/vasu/Desktop/lift-ops/proofs/s11",
  footage = process.argv[3] || join(base, "footage");
mkdirSync(footage, { recursive: true });
const config = loadConfig();
config.fingerprints.path = join(base, "instant-fingerprints.json");
const app = await serveInstant(config, join(base, "instant-runs"), 4320, false);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 2,
  recordVideo: { dir: footage, size: { width: 1920, height: 1080 } },
});
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.once(sig, () => {
    void Promise.allSettled([
      context.close(),
      browser.close(),
      app.close(),
    ]).then(() => process.exit(143));
  });
const serverProgress: unknown[] = [];
page.on("response", (response) => {
  if (response.url().endsWith("/api/scan"))
    void response
      .text()
      .then((body) => {
        for (const line of body.trim().split("\n")) {
          const event = JSON.parse(line);
          if (event.stage) serverProgress.push(event);
        }
      })
      .catch(() => {});
});
const start = performance.now(),
  events: { atSeconds: number; event: string }[] = [];
const mark = (event: string) =>
  events.push({ atSeconds: (performance.now() - start) / 1000, event });
try {
  await page.goto(app.url);
  await page.waitForTimeout(100);
  if (errors.length) throw new Error(errors.join("; "));
  mark("URL entry visible");
  await page.screenshot({ path: join(footage, slug + "-entry.png") });
  await page.getByLabel("Website URL").fill(target);
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Scan & hear my page" }).click();
  mark("Scan submitted");
  await Promise.race([
    page
      .getByRole("link", { name: "Hear your page & review preview →" })
      .waitFor({ timeout: 180000 }),
    page
      .waitForFunction(
        () =>
          document
            .getElementById("result")
            ?.textContent?.includes("No success claimed."),
        {},
        { timeout: 180000 },
      )
      .then(async () => {
        throw new Error(await page.locator("#result").innerText());
      }),
  ]);
  mark("Full gate result and report ready");
  await page.screenshot({ path: join(footage, slug + "-timing.png") });
  await page
    .getByRole("link", { name: "Hear your page & review preview →" })
    .click();
  await page.getByRole("button", { name: "Hear your page ▶" }).waitFor();
  await page.getByRole("button", { name: "Hear your page ▶" }).click();
  mark("Before audio playing");
  await page.screenshot({ path: join(footage, slug + "-hear.png") });
  await page.waitForFunction(
    () => {
      const a = document.querySelector<HTMLAudioElement>("#listen-before");
      return a?.ended;
    },
    {},
    { timeout: 60000 },
  );
  mark("Before audio ended");
  await page
    .getByRole("heading", { name: "Watch the customer path" })
    .scrollIntoViewIfNeeded();
  mark("Original and candidate screenshots visible");
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(footage, slug + "-preview.png") });
  await page.locator("#hear-title").scrollIntoViewIfNeeded();
  if (await page.locator("#listen-after").count()) {
    await page
      .locator("#listen-after")
      .evaluate((a: HTMLAudioElement) => a.play());
    mark("After audio playing");
    await page.waitForFunction(
      () => document.querySelector<HTMLAudioElement>("#listen-after")?.ended,
      {},
      { timeout: 60000 },
    );
    mark("After audio ended");
  }
  const id = new URL(page.url()).pathname.split("/")[2],
    dir = join(base, "instant-runs", id),
    r = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
  for (const clip of [r.hear?.before, r.hear?.after].filter(Boolean))
    for (const name of [clip.audio, clip.transcript])
      copyFileSync(join(dir, name), join(footage, slug + "-" + name));
  writeFileSync(
    join(footage, slug + "-timeline.json"),
    JSON.stringify(
      {
        target,
        gate: r.gate,
        timing: r.timing,
        events,
        serverProgress,
        runDirectory: dir,
        beforeFindings: r.before.findings.filter((f: any) => f.source === "axe")
          .length,
        afterFindings: r.after.findings.filter((f: any) => f.source === "axe")
          .length,
        patches: r.spec.ops.length,
        scannedAt: r.scannedAt,
      },
      null,
      2,
    ),
  );
  await page.close();
  const video = await page.video()!.path();
  await context.close();
  renameSync(video, join(footage, slug + "-instant.webm"));
} finally {
  await context.close();
  await browser.close();
  await app.close();
}
