import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadavg } from "node:os";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { loadConfig, loadSecrets } from "../../fixer/config.ts";
import { renderReport } from "../../fixer/report.ts";
import { stripSecretsFromText } from "../../orchestrator/src/secrets.ts";
loadSecrets();
process.env.LIFT_LLM_CACHE = "/Users/vasu/Desktop/lift-ops/llm-cache/s11";
const base = "/Users/vasu/Desktop/lift-ops/proofs/s11/judges";
mkdirSync(base, { recursive: true });
const c = loadConfig();
c.fingerprints.path = join(base, "fingerprints.json");
const browser = await chromium.launch({ headless: true });
const rows = [];
try {
  for (const url of readFileSync("scripts/s11/judges.txt", "utf8")
    .trim()
    .split("\n")) {
    if (loadavg()[0] > 8)
      throw new Error("Machine load exceeds 8; resume after renderer yields");
    const dir = join(base, new URL(url).hostname);
    try {
      const result = await evaluateUrl(url, c, dir, browser, {
        record: true,
        hear: true,
        onProgress: (e) => console.error(JSON.stringify({ url, ...e })),
      });
      writeFileSync(
        join(dir, "report.html"),
        renderReport(result, { controls: false }),
      );
      writeFileSync(join(dir, "config.json"), JSON.stringify(c, null, 2));
      rows.push({
        url,
        gate: result.gate,
        before: result.before.findings.filter((f) => f.source === "axe").length,
        after: result.after.findings.filter((f) => f.source === "axe").length,
        patches: result.spec.ops.length,
        writer: result.writer,
        timing: result.timing,
        hear: result.hear,
        recording: result.artifacts.recording,
      });
    } catch (e) {
      rows.push({ url, error: stripSecretsFromText(String(e)) });
    }
    writeFileSync(join(base, "summary.json"), JSON.stringify(rows, null, 2));
    console.error(JSON.stringify(rows.at(-1)));
  }
} finally {
  await browser.close();
}
