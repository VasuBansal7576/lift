import { fallbackOps } from "../fixer/rules.ts";
import { captureReading, renderTreeAudioPair } from "../fixer/hear.ts";
import { createHash } from "node:crypto";
import { languageResults } from "../fixer/languages/results.ts";
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { loadConfig } from "../fixer/config.ts";
import { CrawlPolicy } from "../fixer/policy.ts";
import { collect } from "../fixer/scan.ts";
import { writeSpec } from "../fixer/writer.ts";
import { applyRuntime, installRuntime } from "../fixer/runtime.ts";
import {
  baseLanguage,
  identifyLanguages,
  configureLanguages,
  elementLanguage,
} from "../fixer/languages/id.ts";
import {
  availableVoices,
  chooseVoice,
  hearPassage,
} from "../fixer/languages/voices.ts";
import type { ScanSnapshot } from "../fixer/types.ts";
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
if (!arg("--targets"))
  throw Error(
    "Usage: npm run eval:languages -- --targets <json> [--out <directory>] [--generate] [--record]",
  );
const targets: { url: string; expected: string; signal: string }[] = JSON.parse(
  readFileSync(arg("--targets")!, "utf8"),
);
if (
  !Array.isArray(targets) ||
  !targets.length ||
  targets.some((t) => !t.url || !t.expected || !t.signal)
)
  throw Error(
    "Each target requires url, expected language and human-checkable signal",
  );
const out = resolve(arg("--out") || "artifacts/languages");
mkdirSync(out, { recursive: true });
if (arg("--config"))
  configureLanguages(JSON.parse(readFileSync(arg("--config")!, "utf8")));
const c = loadConfig(arg("--fixer-config"));
c.gemini.enabled = process.argv.includes("--generate");
c.rules = {
  ...c.rules,
  contrast: false,
  focus: false,
  targets: false,
  keyboard: false,
};
c.vision.local.enabled = process.argv.includes("--local-generation"); // explicit; bulk never silently launches local AI batches
c.ocr.enabled = false;
c.ocr.maxImages = 0;
const sourceFiles = [
  "fixer/languages/core.ts",
  "fixer/languages/id.ts",
  "fixer/rules.ts",
  "fixer/writer.ts",
  "fixer/dom.ts",
  "fixer/scan.ts",
  "runtime/runtime.js",
  "runtime/patch-rules.js",
  "scripts/languages-eval.ts",
];
const sourceDigest = createHash("sha256")
  .update(sourceFiles.map((f) => f + "\n" + readFileSync(f, "utf8")).join("\n"))
  .digest("hex");
const policy = new CrawlPolicy(c);
const browser = await chromium.launch();
const rows: any[] = [];
const voices = await availableVoices();
try {
  for (const [i, target] of targets.entries()) {
    const dir = join(out, String(i + 1).padStart(2, "0"));
    mkdirSync(dir, { recursive: true });
    const row: any = {
      ...target,
      at: new Date().toISOString(),
      status: "blocked",
      languageCorrect: null,
      langFixCorrect: null,
      repairLanguageCorrect: null,
      gatePass: null,
      newAxe: null,
    };
    let context;
    try {
      await policy.allow(target.url, false);
      context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        serviceWorkers: "block",
        bypassCSP: true,
        ...(process.argv.includes("--record")
          ? { recordVideo: { dir, size: { width: 1280, height: 800 } } }
          : {}),
      });
      await policy.install(context);
      await installRuntime(context);
      const page = await context.newPage();
      const response = await page.goto(target.url, {
        waitUntil: "domcontentloaded",
        timeout: c.navigationTimeoutMs,
      });
      if (!response?.ok()) throw Error(`HTTP ${response?.status()}`);
      await page.waitForTimeout(c.settleMs);
      const first = await collect(page, c);
      const scan = { ...first, tasks: {} as ScanSnapshot["tasks"], tree: "" };
      row.finalUrl = page.url();
      row.title = scan.title;
      row.declared = scan.lang;
      row.detected = scan.language;
      row.sample = scan.documentText?.slice(0, 2500);
      row.languageCorrect =
        baseLanguage(scan.language?.language) === baseLanguage(target.expected);
      const langOnly = {
        ...c,
        rules: {
          lang: true,
          labels: false,
          alt: false,
          contrast: false,
          focus: false,
          targets: false,
          keyboard: false,
        },
      };
      const counterfactual = (declaration: string) => {
        const planned = fallbackOps(
          { ...scan, lang: declaration },
          langOnly,
        ).ops.find(
          (o) =>
            o.op === "setAttribute" &&
            o.selector === "html" &&
            o.name === "lang",
        );
        return {
          inputDeclaration: declaration,
          proposed: planned?.op === "setAttribute" ? planned.value : null,
          correct:
            planned?.op === "setAttribute"
              ? baseLanguage(planned.value) === baseLanguage(target.expected)
              : null,
        };
      };
      row.langCounterfactual = {
        label:
          "Counterfactual missing/wrong declaration on captured live text; not a source-site defect",
        missing: counterfactual(""),
        wrong: counterfactual(
          baseLanguage(target.expected) === "en" ? "es" : "en",
        ),
      };
      await page.screenshot({ path: join(dir, "before.png") });
      const generated = await writeSpec(
        page,
        scan,
        c,
        arg("--cache") || join(out, "model-cache"),
        dir,
      );
      row.proposed = generated.spec.ops;
      row.pending = generated.pending;
      row.writer = generated.writer;
      row.modelCalls = generated.llmCalls;
      const langOps = generated.spec.ops.filter(
        (o) =>
          o.op === "setAttribute" && o.selector === "html" && o.name === "lang",
      );
      row.langFixCorrect = langOps.length
        ? langOps.every(
            (o) =>
              o.op === "setAttribute" &&
              baseLanguage(o.value) === baseLanguage(target.expected),
          )
        : null;
      const speechOp = generated.spec.ops.find(
        (o) =>
          o.op === "setAttribute" &&
          ["alt", "aria-label"].includes(o.name) &&
          o.value,
      );
      const beforeReading =
        process.argv.includes("--audio") && speechOp?.op === "setAttribute"
          ? await captureReading(page, speechOp.selector)
          : null;
      const applied = await applyRuntime(page, generated.spec);
      if (!applied.ok) throw Error("Runtime rejected patch: " + applied.error);
      const after = await collect(page, c);
      const key = (f: any) => f.rule + "|" + f.selector;
      const beforeKeys = new Set(
        scan.findings.filter((f) => f.source === "axe").map(key),
      );
      row.newAxeFindings = after.findings.filter(
        (f) => f.source === "axe" && !beforeKeys.has(key(f)),
      );
      row.newAxe = row.newAxeFindings.length;
      row.gatePass = row.newAxe === 0;
      row.beforeAxe = scan.findings.filter((f) => f.source === "axe").length;
      row.afterAxe = after.findings.filter((f) => f.source === "axe").length;
      const spoken = generated.spec.ops.filter(
        (o) =>
          o.op === "setAttribute" &&
          ["alt", "aria-label", "title"].includes(o.name) &&
          o.value,
      );
      const detections = await identifyLanguages(
        spoken.map((o) => (o.op === "setAttribute" ? o.value : "")),
        12,
      );
      row.repairs = spoken.map((op, n) => ({
        op,
        detected: detections[n],
        targetLanguage:
          op.op === "setAttribute"
            ? elementLanguage(
                scan.elements.find((e) => e.selector === op.selector)!,
                scan,
              )
            : null,
      }));
      row.repairLanguageCorrect = spoken.length
        ? row.repairs
            .filter((r: any) => r.detected.reliable)
            .every(
              (r: any) =>
                baseLanguage(r.detected.language) ===
                baseLanguage(r.targetLanguage),
            ) && detections.every((d) => d.reliable)
        : null;
      row.unverifiedShortRepairs = detections.filter((d) => !d.reliable).length;
      await page.screenshot({ path: join(dir, "proposal.png") });
      if (process.argv.includes("--audio") && row.gatePass && beforeReading) {
        row.hear = await renderTreeAudioPair(
          beforeReading,
          await captureReading(
            page,
            speechOp?.op === "setAttribute" ? speechOp.selector : undefined,
          ),
          dir,
        );
      }
      if (!row.gatePass)
        await page.reload({
          waitUntil: "domcontentloaded",
          timeout: c.navigationTimeoutMs,
        });
      // This is a local audit candidate, never a traffic-ready artifact without a passed full fixer gate.
      await page.screenshot({ path: join(dir, "after.png") });
      const sample = (scan.documentText || "").slice(0, 500);
      row.voice = chooseVoice(
        scan.language?.language || target.expected,
        voices,
      );
      if (process.argv.includes("--audio") && scan.language?.language)
        row.audio = await hearPassage(
          sample,
          scan.language.language,
          join(dir, "narration.aiff"),
          voices,
        );
      row.status = "measured";
      writeFileSync(
        join(dir, "patch.json"),
        JSON.stringify(generated.spec, null, 2),
      );
    } catch (e) {
      row.error = (e as Error).message;
    } finally {
      await context?.close();
    }
    rows.push(row);
    writeFileSync(
      join(out, "results.json"),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          protocol: 2,
          sourceDigest,
          rows,
          scope:
            "Language/alt/label repairs only, other rules disabled. Live pages; expected language is publisher/URL evidence, not bilingual review. No source site changed. No model call or repair means not measured, never passed.",
        },
        null,
        2,
      ),
    );
    process.stderr.write(
      `${i + 1}/${targets.length} ${target.expected} ${row.status} ${row.detected?.language || row.error || "uncertain"}\n`,
    );
  }
} finally {
  await browser.close();
}
const result = {
  ...languageResults(rows),
  artifacts: { results: join(out, "results.json") },
  limitations: [
    "No repair or lang correction means not measured, never a successful fix",
    "Short literal author copies can be served while independently uncertain to statistical ID",
    "No bilingual human review or conversion experiment was performed",
  ],
};
writeFileSync(join(out, "summary.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
