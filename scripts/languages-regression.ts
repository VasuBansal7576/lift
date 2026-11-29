/** Differential regression audit. Both engines consume the exact same retained public HTTP responses.
 * HARs and full results can include publisher content; keep --out outside git. No traffic is sent.
 */
import { scriptsIn } from "../fixer/languages/core.ts";
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { loadConfig } from "../fixer/config.ts";
import { CrawlPolicy } from "../fixer/policy.ts";
import { evaluateUrl } from "../fixer/evaluate.ts";
const arg = (key: string) => {
  const n = process.argv.indexOf(key);
  return n < 0 ? undefined : process.argv[n + 1];
};
if (!arg("--baseline-root") || !arg("--targets") || !arg("--out"))
  throw Error(
    "Use --baseline-root <git-archive tree with node_modules> --targets <json> --out <private dir> [--reuse] [--offset N --limit N]",
  );
const baselineRoot = resolve(arg("--baseline-root")!);
const baseline = await import(
  pathToFileURL(join(baselineRoot, "fixer/evaluate.ts")).href
);
const baselineConfig = await import(
  pathToFileURL(join(baselineRoot, "fixer/config.ts")).href
);
const targets = JSON.parse(readFileSync(arg("--targets")!, "utf8")).slice(
  Number(arg("--offset") || 0),
  Number(arg("--offset") || 0) + Number(arg("--limit") || 100),
);
const sourceFiles = [
  "fixer/dom.ts",
  "fixer/scan.ts",
  "fixer/stability.ts",
  "fixer/evaluate.ts",
  "fixer/writer.ts",
  "fixer/rules.ts",
  "fixer/languages/core.ts",
  "fixer/languages/id.ts",
  "fixer/languages/config.json",
  "scripts/languages-regression.ts",
];
const sourceIdentity = () =>
  createHash("sha256")
    .update(
      sourceFiles.map((f) => f + "\n" + readFileSync(f, "utf8")).join("\n"),
    )
    .digest("hex");
const sourceDigest = sourceIdentity();
const out = resolve(arg("--out")!);
mkdirSync(out, { recursive: true });
const settings = (c: any) => {
  c.gemini.enabled = false;
  c.vision.local.enabled = false;
  c.ocr.enabled = false;
  c.ocr.maxImages = 0;
  c.fingerprints.enabled = false;
  c.fingerprints.learn = false;
  return c;
};
const config = settings(loadConfig()),
  policy = new CrawlPolicy(config),
  browser = await chromium.launch();
const hash = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
const previous =
  process.argv.includes("--reuse") &&
  existsSync(join(out, arg("--results-file") || "results.json"))
    ? JSON.parse(
        readFileSync(
          join(out, arg("--results-file") || "results.json"),
          "utf8",
        ),
      ).rows
    : [];
const rows: any[] = [];
const measures = (r: any) => ({
  gate: r.gate,
  labels: r.spec.ops.filter(
    (o: any) => o.op === "setAttribute" && o.name === "aria-label",
  ).length,
  alts: r.spec.ops.filter(
    (o: any) => o.op === "setAttribute" && o.name === "alt" && o.value,
  ).length,
  patches: r.spec.ops.length,
  lang: r.after.lang,
  language: r.before.language || null,
  scripts: scriptsIn(r.before.documentText || ""),
  beforeHtmlHasLang: r.before.findings.filter(
    (f: any) => f.rule === "html-has-lang",
  ).length,
  afterHtmlHasLang: r.after.findings.filter(
    (f: any) => f.rule === "html-has-lang",
  ).length,
  newViolations: r.metrics.new_violations_introduced,
  visualChange: r.metrics.visual_change,
  pending: r.pending,
  ops: r.spec.ops,
});
try {
  for (const target of targets) {
    const dir = join(out, hash(target.url).slice(0, 12));
    mkdirSync(dir, { recursive: true });
    const har = join(dir, "source.har"),
      captureFile = join(dir, "capture.json");
    const row: any = {
      ...target,
      at: new Date().toISOString(),
      status: "blocked",
      failures: [],
    };
    try {
      const priorBlocked = previous.find(
        (r: any) => r.url === target.url && r.status === "blocked" && r.error,
      );
      if (
        process.argv.includes("--reuse") &&
        priorBlocked &&
        !existsSync(captureFile)
      )
        throw Error(
          "Retained source failure; no new request: " + priorBlocked.error,
        );
      await policy.allow(target.url, false);
      if (!process.argv.includes("--reuse") || !existsSync(har)) {
        const context = await browser.newContext({
          serviceWorkers: "block",
          viewport: { width: 1280, height: 800 },
          recordHar: { path: har, content: "embed", mode: "full" },
        });
        try {
          await policy.install(context);
          const page = await context.newPage();
          const response = await page.goto(target.url, {
            waitUntil: "domcontentloaded",
            timeout: config.navigationTimeoutMs,
          });
          if (
            !response?.ok() ||
            !/text\/html/i.test(response.headers()["content-type"] || "")
          )
            throw Error("Source returned " + response?.status());
          await page.waitForTimeout(2500);
          writeFileSync(
            captureFile,
            JSON.stringify(
              {
                url: page.url(),
                at: new Date().toISOString(),
                title: await page.title(),
                lang: await page.locator("html").getAttribute("lang"),
                sourceSha256: hash(await response.body()),
                scripts: (await page.locator("body").innerText()).match(
                  /\p{Script=Devanagari}/u,
                )
                  ? "Includes Devanagari"
                  : "No Devanagari observed",
              },
              null,
              2,
            ),
          );
          await page.screenshot({ path: join(dir, "source.png") });
        } finally {
          await context.close();
        }
      }
      row.capture = JSON.parse(readFileSync(captureFile, "utf8"));
      for (const engine of ["main", "branch"]) {
        const context = await browser.newContext({
          bypassCSP: true,
          serviceWorkers: "block",
          reducedMotion: "reduce",
          viewport: { width: 1280, height: 800 },
        });
        const hashes: string[] = [],
          pending: Promise<void>[] = [];
        try {
          await context.routeFromHAR(har, { notFound: "abort" });
          context.on("response", (response) => {
            const req = response.request();
            if (
              req.isNavigationRequest() &&
              !req.frame().parentFrame() &&
              response.status() === 200 &&
              /text\/html/i.test(response.headers()["content-type"] || "")
            )
              pending.push(
                response
                  .body()
                  .then((b) => {
                    hashes.push(hash(b));
                  })
                  .catch(() => {}),
              );
          });
          const result = await (
            engine === "main" ? baseline.evaluateUrl : evaluateUrl
          )(
            target.url,
            engine === "main"
              ? settings(baselineConfig.loadConfig())
              : settings(loadConfig()),
            join(dir, engine),
            browser,
            { context, record: false, hear: false },
          );
          await Promise.all(pending);
          if (
            !hashes.length ||
            hashes.some((h) => h !== row.capture.sourceSha256)
          )
            throw Error(engine + ": source response digest mismatch");
          row[engine] = { ...measures(result), htmlDigests: hashes };
        } finally {
          await context.close();
        }
      }
      row.status = "compared";
      const m = row.main,
        b = row.branch;
      if (b.newViolations !== 0) row.failures.push("New axe violations");
      if (m.gate.passed) {
        if (!b.gate.passed)
          row.failures.push("Previously gated page is blocked");
        for (const count of ["labels", "alts", "patches"])
          if (b[count] < m[count])
            row.failures.push(
              count + " dropped " + m[count] + " -> " + b[count],
            );
      }
      if (
        target.expected === "en" &&
        (!b.language?.reliable || b.language.language?.split("-")[0] !== "en")
      )
        row.failures.push("English identification did not reach confidence");
      if (
        b.language?.reliable &&
        m.gate.passed &&
        (!b.lang || b.afterHtmlHasLang)
      )
        row.failures.push("Confident page document language remains missing");
      if (
        target.expected === "mixed" &&
        (!b.scripts.includes("Devanagari") || !b.scripts.includes("Latin"))
      )
        row.failures.push(
          "Requested mixed-script source did not contain Devanagari",
        );
    } catch (e) {
      row.error = (e as Error).message;
    }
    rows.push(row);
    writeFileSync(
      join(out, arg("--results-file") || "results.json"),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          baseline: arg("--baseline-root"),
          baselineRef: arg("--baseline-ref") || "supplied archive",
          sourceDigest,
          scope:
            "Live public HTTP capture replayed identically to both production fixers; model/OCR disabled. Source scripts and gates remain active. No source website changed.",
          rows,
        },
        null,
        2,
      ),
    );
    process.stderr.write(
      `${rows.length}/${targets.length} ${target.url} ${row.status} ${row.error || row.failures.join("; ") || "no regression"}\n`,
    );
  }
} finally {
  await browser.close();
}
if (sourceIdentity() !== sourceDigest)
  throw Error(
    "Implementation changed during comparison; repeat before claiming a result",
  );
const compared = rows.filter((r) => r.status === "compared"),
  failures = compared.flatMap((r) =>
    r.failures.map((reason: string) => ({ url: r.url, reason })),
  );
if (compared.length < Number(arg("--minimum") || 10))
  failures.push({
    url: "evaluation coverage",
    reason: "Fewer than ten pages compared",
  });
const summary = {
  score: compared.length
    ? compared.filter((r) => !r.failures.length).length / compared.length
    : 0,
  metrics: {
    attempted: rows.length,
    compared: compared.length,
    regressions: failures.length,
    mainGated: compared.filter((r) => r.main.gate.passed).length,
    branchGated: compared.filter((r) => r.branch.gate.passed).length,
    failures,
    blocked: rows
      .filter((r) => r.status !== "compared")
      .map((r) => ({ url: r.url, error: r.error })),
  },
};
writeFileSync(
  join(out, arg("--summary-file") || "summary.json"),
  JSON.stringify(summary, null, 2),
);
console.log(JSON.stringify(summary));
if (failures.length) process.exitCode = 1;
