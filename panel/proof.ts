/** Local proof driver, never part of target/action/score logic. Public tasks are read-only. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { loadSecrets } from "../fixer/config.ts";
import { runPanel } from "./index.ts";
import { renderPanelReport } from "./report.ts";
import { installRuntime, applyRuntime } from "../fixer/runtime.ts";
import type { PanelConfig, PanelTask } from "./types.ts";
import type { PatchSpec } from "../shared/patch-spec.ts";
loadSecrets();
const outAt = process.argv.indexOf("--out");
const out =
  outAt >= 0
    ? process.argv[outAt + 1]
    : "/Users/vasu/Desktop/lift-ops/proofs/s12";
const which = process.argv[2] ?? "demo";
const configAt = process.argv.indexOf("--config");
const config: Partial<PanelConfig> =
  configAt >= 0
    ? JSON.parse(await readFile(process.argv[configAt + 1], "utf8"))
    : process.argv.includes("--heuristic")
      ? { provider: "heuristic" }
      : {};
const personaAt = process.argv.indexOf("--personas");
const personas =
  personaAt >= 0
    ? (process.argv[personaAt + 1].split(
        ",",
      ) as import("./types.ts").PersonaId[])
    : undefined;
const targetDir = resolve(
  out,
  (which === "demo" ? "demo" : `public-${which}`) +
    (personas ? `-${personas.join("-")}` : ""),
);
const targets: Record<string, { url: string; task: PanelTask }> = {
  example: {
    url: "https://example.com/",
    task: {
      description: "Learn more about example domains",
      success: { kind: "url", includes: "iana.org" },
    },
  },
  cern: {
    url: "https://info.cern.ch/",
    task: {
      description: "Browse the first website",
      success: { kind: "url", includes: "/hypertext/WWW/TheProject.html" },
    },
  },
  python: {
    url: "https://www.python.org/",
    task: {
      description: "Open Downloads",
      success: { kind: "url", includes: "/downloads/" },
    },
  },
  gnu: {
    url: "https://www.gnu.org/",
    task: {
      description: "Open Philosophy",
      success: { kind: "url", includes: "/philosophy/" },
    },
  },
  mdn: {
    url: "https://developer.mozilla.org/en-US/",
    task: {
      description: "Open CSS documentation",
      success: { kind: "url", includes: "/Web/CSS" },
    },
  },
  wikipedia: {
    url: "https://www.wikipedia.org/",
    task: {
      description: "Open English Wikipedia",
      success: { kind: "url", includes: "en.wikipedia.org" },
    },
  },
};
await mkdir(targetDir, { recursive: true });
if (which === "demo") {
  const spec = JSON.parse(
    await readFile(
      new URL("../runtime/checkout-treatment.json", import.meta.url),
      "utf8",
    ),
  ) as PatchSpec;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext();
    await installRuntime(ctx);
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4340/checkout/");
    await page.waitForTimeout(500);
    const before = await new AxeBuilder({ page }).analyze();
    const applied = await applyRuntime(page, spec);
    const after = await new AxeBuilder({ page }).analyze();
    const newRules = after.violations.filter(
      (v) => !before.violations.some((b) => b.id === v.id),
    );
    const passed =
      applied.ok &&
      newRules.length === 0 &&
      !after.violations.some((v) =>
        ["button-name", "label", "color-contrast"].includes(v.id),
      );
    await writeFile(
      resolve(targetDir, "gate.json"),
      JSON.stringify(
        {
          passed,
          applied,
          before: before.violations.map((v) => v.id),
          after: after.violations.map((v) => v.id),
          newRules: newRules.map((v) => v.id),
        },
        null,
        2,
      ),
    );
    if (!passed) throw new Error("Demo patch gate failed");
    await ctx.close();
  } finally {
    await browser.close();
  }
  const report = await runPanel({
    pageFactory: async (context) => {
      await installRuntime(context);
      const page = await context.newPage();
      await page.goto("http://127.0.0.1:4340/checkout/");
      return page;
    },
    task: {
      description: "Open cart and reach checkout",
      success: { kind: "accessibility", role: "heading", name: "Checkout" },
    },
    variant: {
      id: spec.id,
      apply: async (page) => {
        const applied = await applyRuntime(page, spec);
        if (!applied.ok) throw new Error("Patch failed");
      },
    },
    seed: 12,
    config,
    outputDir: targetDir,
  });
  const view = structuredClone(report);
  for (const run of [view.before, view.after])
    for (const r of run?.results ?? [])
      if (r.videoPath) r.videoPath = relative(targetDir, r.videoPath);
  await writeFile(resolve(targetDir, "report.html"), renderPanelReport(view));
  console.log(
    JSON.stringify({
      target: which,
      before: report.before.results.map((r) => ({
        persona: r.persona,
        completion: r.completion,
        steps: r.steps,
        timeMs: r.timeMs,
        reason: r.failureReason,
        planner: r.planner,
      })),
      after: report.after?.results.map((r) => ({
        persona: r.persona,
        completion: r.completion,
        steps: r.steps,
        timeMs: r.timeMs,
        reason: r.failureReason,
        planner: r.planner,
      })),
      path: report.jsonPath,
    }),
  );
} else {
  const target = targets[which];
  if (!target) throw new Error("Unknown proof target");
  const report = await runPanel({
    ...target,
    personas,
    seed: 12,
    config: {
      ...config,
      maxSteps: 40,
      maxStates: 20,
      maxCandidatesPerState: 8,
      maxTimeMs: 60000,
    },
    outputDir: targetDir,
  });
  const view = structuredClone(report);
  for (const r of view.before.results)
    for (const asset of [
      r,
      r.rates?.representativeSuccess,
      r.rates?.representativeFailure,
    ])
      if (asset?.videoPath)
        asset.videoPath = relative(targetDir, asset.videoPath);
  await writeFile(resolve(targetDir, "report.html"), renderPanelReport(view));
  console.log(
    JSON.stringify({
      target: which,
      results: report.before.results.map((r) => ({
        persona: r.persona,
        completion: r.completion,
        steps: r.steps,
        timeMs: r.timeMs,
        reason: r.failureReason,
        planner: r.planner,
      })),
      path: report.jsonPath,
    }),
  );
}
