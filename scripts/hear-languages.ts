import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { hearPageBlocks } from "../fixer/languages/voices.ts";
import { loadConfig } from "../fixer/config.ts";
import { CrawlPolicy } from "../fixer/policy.ts";
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
const url = arg("--url");
if (!url)
  throw Error(
    "Usage: npm run hear:languages -- --url <public-url> --out <directory>",
  );
const out = resolve(arg("--out") || "artifacts/hear-languages");
mkdirSync(out, { recursive: true });
const policy = new CrawlPolicy(loadConfig());
await policy.allow(url, false);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await policy.install(context);
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  const blocks = await page.locator("h1,h2,p").evaluateAll((nodes) =>
    nodes
      .filter((n) => n.getClientRects().length && !n.querySelector("h1,h2,p"))
      .map((n) => ({
        text: (n.textContent || "").trim().slice(0, 1000),
        lang: n.closest("[lang]")?.getAttribute("lang") || "",
      }))
      .filter((n) => n.text.length >= 20)
      .slice(0, 12),
  );
  const results = await hearPageBlocks(blocks, `${out}/passage`);
  const evidence = {
    at: new Date().toISOString(),
    url,
    label: "Synthesised page-text narration, not a screen reader",
    blocks,
    results,
  };
  writeFileSync(`${out}/evidence.json`, JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence));
} finally {
  await browser.close();
}
