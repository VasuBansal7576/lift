import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { loadavg } from "node:os";
import { loadConfig, loadSecrets } from "../../fixer/config.ts";
import { evaluateUrl } from "../../fixer/evaluate.ts";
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
const config = loadConfig(arg("--config", "scripts/s11/reuse-heldout.json"));
config.fingerprints.path = resolve(
  arg(
    "--library",
    "/Users/vasu/Desktop/lift-ops/proofs/s11/training-library.json",
  ),
);
config.fingerprints.learn = false;
const frozen = digest(readFileSync(config.fingerprints.path, "utf8"));
const targets = readFileSync(
  arg("--targets", "scripts/s11/reuse-heldout.txt"),
  "utf8",
)
  .trim()
  .split(/\r?\n/)
  .filter((x) => x && !x.startsWith("#"));
const out = resolve(arg("--out", "artifacts/s11-reuse-heldout"));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(),
  context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    bypassCSP: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
let rows: any[] =
  process.argv.includes("--resume") && existsSync(join(out, "rows.json"))
    ? JSON.parse(readFileSync(join(out, "rows.json"), "utf8"))
    : [];
const incomplete = rows.filter(
  (r) => !rows.some((other) => other.url === r.url && other.arm !== r.arm),
);
if (incomplete.length) {
  writeFileSync(
    join(out, "interrupted-rows.json"),
    JSON.stringify(incomplete, null, 2),
  );
  rows = rows.filter((r) => !incomplete.some((p) => p.url === r.url));
}
try {
  for (const [i, url] of targets.entries()) {
    if (rows.filter((r) => r.url === url).length === 2) continue;
    for (const enabled of i % 2 ? [true, false] : [false, true]) {
      if (loadavg()[0] > 8)
        throw new Error("Load exceeds 8; resume remaining paired cases later");
      const startLoad = loadavg()[0],
        arm = enabled ? "cache-on" : "cache-off",
        c = { ...config, fingerprints: { ...config.fingerprints, enabled } },
        dir = join(out, digest(url).slice(0, 12), arm),
        started = performance.now();
      try {
        const result = await evaluateUrl(url, c, dir, browser, {
          context,
          record: false,
        });
        writeFileSync(join(dir, "config.json"), JSON.stringify(c, null, 2));
        writeFileSync(
          join(dir, "report.html"),
          renderReport(result, { controls: false }),
        );
        rows.push({
          url,
          arm,
          startLoad,
          endLoad: loadavg()[0],
          measurementContended: loadavg()[0] > 8,
          totalMs: performance.now() - started,
          timing: result.timing,
          gate: result.gate,
          fingerprints: result.fingerprints,
          patches: result.spec.ops.length,
          before: result.before.findings.filter((f) => f.source === "axe")
            .length,
          after: result.after.findings.filter((f) => f.source === "axe").length,
          qualityScore: result.score,
          llmCalls: result.llmCalls,
        });
      } catch (error) {
        rows.push({
          url,
          arm,
          startLoad,
          endLoad: loadavg()[0],
          measurementContended: loadavg()[0] > 8,
          totalMs: performance.now() - started,
          error: stripSecretsFromText(String(error)),
        });
      }
      if (digest(readFileSync(config.fingerprints.path, "utf8")) !== frozen)
        throw new Error("Held-out library changed; comparison invalid");
      writeFileSync(join(out, "rows.json"), JSON.stringify(rows, null, 2));
      console.error(JSON.stringify(rows.at(-1)));
    }
  }
} finally {
  await browser.close();
}
const on = rows.filter((r) => r.arm === "cache-on"),
  complete = on.filter((r) => !r.error),
  eligible = complete.reduce((n, r) => n + (r.fingerprints?.eligible || 0), 0),
  hits = complete.reduce((n, r) => n + (r.fingerprints?.hits || 0), 0);
const median = (values: number[]) => {
  const v = values.sort((a, b) => a - b);
  return v.length
    ? (v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2
    : null;
};
const paired = targets
  .map((url) => ({
    url,
    on: rows.find((r) => r.url === url && r.arm === "cache-on"),
    off: rows.find((r) => r.url === url && r.arm === "cache-off"),
  }))
  .filter(
    (p) =>
      p.on &&
      !p.on.error &&
      !p.on.measurementContended &&
      p.off &&
      !p.off.error &&
      !p.off.measurementContended,
  );
const result = {
  score:
    (complete.reduce(
      (n, r) =>
        n + r.qualityScore - r.totalMs / 1000 - (r.gate.passed ? 0 : 100),
      0,
    ) -
      100 * (on.length - complete.length)) /
    targets.length,
  metrics: {
    requested: targets.length,
    completed: complete.length,
    failures: on.length - complete.length,
    eligible,
    hits,
    hitRate: eligible ? hits / eligible : 0,
    gatedHits: complete.reduce(
      (n, r) => n + (r.fingerprints?.gatedHits || 0),
      0,
    ),
    crossOriginHits: complete.reduce(
      (n, r) => n + (r.fingerprints?.crossOriginHits || 0),
      0,
    ),
    cacheOnMedianSeconds: median(paired.map((p) => p.on.totalMs / 1000)),
    cacheOffMedianSeconds: median(paired.map((p) => p.off.totalMs / 1000)),
    medianPairedSpeedup: median(
      paired.map((p) => p.off.totalMs / p.on.totalMs),
    ),
    libraryUnchanged: true,
    libraryDigest: frozen,
    order: "alternating cache-off/on and cache-on/off by declared target index",
  },
  rows,
};
writeFileSync(join(out, "summary.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
