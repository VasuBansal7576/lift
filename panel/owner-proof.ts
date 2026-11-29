import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig, loadSecrets } from "../fixer/config.ts";
import { evaluateUrl } from "../fixer/evaluate.ts";
import { attachPanel } from "./owner.ts";
import { chromium } from "@playwright/test";
loadSecrets();
const out =
  process.argv[2] ?? "/Users/vasu/Desktop/lift-ops/proofs/s12/owner-final";
await mkdir(out, { recursive: true });
const c = loadConfig();
c.allowLocal = true;
c.gemini.enabled = false;
c.vision.local.enabled = false;
c.settleMs = 50;
c.keyboardSteps = 8;
c.stepMs = 0;
const scanned = await evaluateUrl(
  "http://127.0.0.1:4340/checkout/",
  c,
  out,
  undefined,
  { record: false },
);
await writeFile(resolve(out, "config.json"), JSON.stringify(c, null, 2));
if (!scanned.gate.passed)
  throw new Error("Owner proof blocked by actual Lift safety gate");
const report = await attachPanel(
  resolve(out, "result.json"),
  {
    description: "Open cart and reach checkout",
    success: { kind: "accessibility", role: "heading", name: "Checkout" },
  },
  process.argv[3]
    ? JSON.parse(await readFile(process.argv[3], "utf8"))
    : undefined,
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  await page.goto("file://" + resolve(out, "report.html"));
  await page.screenshot({
    path: resolve(out, "owner-report.png"),
    fullPage: true,
  });
  await page.close();
} finally {
  await browser.close();
}
await writeFile(
  resolve(out, "summary.json"),
  JSON.stringify(
    {
      label: "SIMULATED",
      specId: scanned.spec.id,
      gate: scanned.gate,
      before: report.before,
      after: report.after,
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify({ gate: scanned.gate, headline: report.before.headline, out }),
);
