import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { loadavg } from "node:os";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { loadConfig, loadSecrets } from "../../fixer/config.ts";
import { renderReport } from "../../fixer/report.ts";
import { digest } from "../../fixer/writer.ts";
import { stripSecretsFromText } from "../../orchestrator/src/secrets.ts";
const arg = (n: string, d: string) =>
  process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d;
loadSecrets();
process.env.LIFT_LLM_CACHE = arg(
  "--cache",
  "/Users/vasu/Desktop/lift-ops/llm-cache/s11",
);
process.env.LIFT_S2_LLM_CACHE = process.env.LIFT_LLM_CACHE;
const legacy = process.argv.includes("--baseline")
  ? await (await import("./baseline-engine.ts")).baselineEngine()
  : undefined;
const c = legacy
  ? legacy.loadConfig(
      process.argv.includes("--config") ? arg("--config", "") : undefined,
    )
  : loadConfig(arg("--config", "fixer/config.json"));
const evaluate = legacy?.evaluateUrl || evaluateUrl;
const targets = readFileSync(
  arg("--targets", "scripts/s11/training.txt"),
  "utf8",
)
  .split(/\r?\n/)
  .filter((x) => x.trim() && !x.startsWith("#"));
const out = resolve(arg("--out", "artifacts/s11-profile"));
mkdirSync(out, { recursive: true });
if (!legacy) c.fingerprints.path = arg("--library", c.fingerprints.path);
const metadataFile = join(out, "run.json"),
  identity = {
    configDigest: digest(c),
    engine: legacy ? "8c55338" : "working-tree",
  };
if (
  process.argv.includes("--resume") &&
  existsSync(metadataFile) &&
  JSON.parse(readFileSync(metadataFile, "utf8")).configDigest !==
    identity.configDigest
)
  throw new Error("Config changed; use a fresh output directory");
if (!existsSync(metadataFile))
  writeFileSync(
    metadataFile,
    JSON.stringify(
      {
        ...identity,
        startedAt: new Date().toISOString(),
        node: process.version,
      },
      null,
      2,
    ),
  );
const rows: any[] =
  process.argv.includes("--resume") && existsSync(join(out, "profile.json"))
    ? JSON.parse(readFileSync(join(out, "profile.json"), "utf8"))
    : [];
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  bypassCSP: true,
  serviceWorkers: "block",
  reducedMotion: "reduce",
});
try {
  for (const url of targets) {
    if (rows.some((r) => r.url === url)) continue;
    if (loadavg()[0] > 8)
      throw new Error(
        "Machine load exceeds 8; rerun remaining URLs after renderer yields",
      );
    const start = performance.now(),
      startLoad = loadavg()[0];
    try {
      const dir = join(out, digest(url).slice(0, 12));
      const r = await evaluate(url, c, dir, browser, {
        record: false,
        context,
      });
      const reportStart = performance.now();
      writeFileSync(join(dir, "report.html"), renderReport(r));
      writeFileSync(join(dir, "config.json"), JSON.stringify(c, null, 2));
      rows.push({
        url,
        startLoad,
        endLoad: loadavg()[0],
        measurementContended: loadavg()[0] > 8,
        totalMs: performance.now() - start,
        timing: r.timing,
        reportMs: performance.now() - reportStart,
        gate: r.gate,
        patches: r.spec.ops.length,
        before: r.before.findings.length,
        after: r.after.findings.length,
        llmCalls: r.llmCalls,
        qualityScore: r.score,
        fingerprints: r.fingerprints,
      });
    } catch (e) {
      rows.push({
        url,
        startLoad,
        endLoad: loadavg()[0],
        measurementContended: loadavg()[0] > 8,
        totalMs: performance.now() - start,
        error: stripSecretsFromText(String(e)),
      });
    }
    writeFileSync(join(out, "profile.json"), JSON.stringify(rows, null, 2));
    console.error(JSON.stringify(rows.at(-1)));
  }
} finally {
  await browser.close();
  legacy?.close();
}
const ok = rows.filter((r) => !r.error),
  times = ok.map((r) => r.totalMs).sort((a, b) => a - b);
const percentile = (q: number) =>
  times.length
    ? times[Math.min(times.length - 1, Math.ceil(times.length * q) - 1)]
    : null;
const score = {
  score:
    (ok.reduce(
      (n, r) =>
        n +
        (r.qualityScore || 0) -
        r.totalMs / 1000 -
        (r.gate.passed ? 0 : 100),
      0,
    ) -
      100 * (targets.length - ok.length)) /
    targets.length,
  metrics: {
    requested: targets.length,
    completed: ok.length,
    failed: rows.length - ok.length,
    medianSeconds: times.length
      ? (times[Math.floor((times.length - 1) / 2)] +
          times[Math.ceil((times.length - 1) / 2)]) /
        2000
      : null,
    p90Seconds: percentile(0.9)! / 1000,
    gatePassed: ok.filter((r) => r.gate.passed).length,
    fingerprintHits: ok.reduce((n, r) => n + (r.fingerprints?.hits || 0), 0),
    fingerprintEligible: ok.reduce(
      (n, r) => n + (r.fingerprints?.eligible || 0),
      0,
    ),
    crossOriginHits: ok.reduce(
      (n, r) => n + (r.fingerprints?.crossOriginHits || 0),
      0,
    ),
  },
  rows,
};
writeFileSync(join(out, "summary.json"), JSON.stringify(score, null, 2));
console.log(JSON.stringify(score));
