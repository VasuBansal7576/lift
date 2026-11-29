#!/usr/bin/env -S npx tsx
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { chromium } from "@playwright/test";
import { loadConfig, loadSecrets } from "./config.ts";
import { evaluateUrl, readResult } from "./evaluate.ts";
import { digest } from "./writer.ts";
import { renderReport } from "./report.ts";
import { serveReport } from "./server.ts";
import { exportApproved } from "./export.ts";
import { prepareEdge } from "./edge.ts";
import type { SiteResult } from "./types.ts";
import { sampleLocalVision } from "./vision-samples.ts";
import { stripSecretsFromText } from "../orchestrator/src/secrets.ts";
export async function main(argv = process.argv.slice(2)) {
  const [command, subject] = argv;
  const arg = (name: string, fallback?: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  loadSecrets();
  const c = loadConfig(arg("--config"));
  if (command === "panel") {
    if (!subject || !arg("--task-file")) throw new Error("Usage: lift panel result.json --task-file task.json [--panel-config config.json]");
    const { attachPanel } = await import("../panel/owner.ts");
    const task = JSON.parse(readFileSync(arg("--task-file")!, "utf8"));
    const config = arg("--panel-config") ? JSON.parse(readFileSync(arg("--panel-config")!, "utf8")) : undefined;
    console.log(JSON.stringify(await attachPanel(subject, task, config)));
    return;
  }
  if (command === "instant") {
    const { serveInstant } = await import("./instant.ts");
    process.env.LIFT_LLM_CACHE ||= arg(
      "--cache",
      join(process.env.HOME || ".", "Desktop/lift-ops/llm-cache/s11"),
    );
    const app = await serveInstant(
      c,
      arg("--out", "artifacts/instant")!,
      Number(arg("--port", "4320")),
      argv.includes("--controls"),
    );
    console.log(
      `Lift instant: ${app.url} · local read-only scans; Ctrl-C closes browser and server`,
    );
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.once(signal, () => {
        void app.close().then(() => process.exit(0));
      });
    return;
  }
  if (command === "reach-attach") {
    if (!subject)
      throw new Error(
        "Usage: lift reach-attach <reach.json> [--base-spec file] [--out directory]",
      );
    const { attachReach } = await import("./reach/attach.ts");
    const spec = await attachReach(
      subject,
      arg("--out", "artifacts/reach-edge")!,
      arg("--base-spec"),
    );
    console.log(JSON.stringify({ id: spec.id, scope: spec.scope }));
    return;
  }
  if (command === "index") {
    if (!subject || subject.startsWith("--"))
      throw new Error(
        "Usage: lift index <urls-file> [--out directory] [--config file]",
      );
    const { runIndex } = await import("./reach/index.ts");
    console.log(
      JSON.stringify(
        await runIndex(
          subject,
          arg("--out", "artifacts/indian-index")!,
          arg("--config"),
        ),
      ),
    );
    return;
  }
  if (command === "reach") {
    if (!subject)
      throw new Error(
        "Usage: lift reach <url> [--out directory] [--reach-config file] [--media-file file --media-source URL]",
      );
    const { prepareReach } = await import("./reach/prepare.ts");
    const mediaFile = arg("--media-file"),
      source = arg("--media-source");
    if (!!mediaFile !== !!source)
      throw new Error("Both media file and source are required");
    const r = await prepareReach(
      subject,
      arg("--out", "artifacts/reach")!,
      arg("--reach-config"),
      mediaFile && source
        ? { file: mediaFile, source, withText: argv.includes("--with-text") }
        : undefined,
    );
    console.log(
      JSON.stringify({ dir: r.dir, gate: r.reach.gate, metrics: r.metrics }),
    );
    return;
  }
  if (command === "guard") {
    const { guardCommand } = await import("../guard/watch.ts");
    if (!subject) throw new Error("Guard URL is required");
    return guardCommand(subject, argv);
  }
  if (command === "agent-ready") {
    const { evaluateAgentTasks } = await import(
      "../agent-readiness/evaluate.ts"
    );
    const { validateTasks } = await import("../agent-readiness/tasks.ts");
    if (!arg("--tasks"))
      throw new Error("--tasks task-manifest.json is required");
    let tasks = validateTasks(
      JSON.parse(readFileSync(arg("--tasks")!, "utf8")),
    );
    const out = resolve(arg("--out", "artifacts/agent-readiness")!);
    mkdirSync(out, { recursive: true });
    const resultFile = arg("--result");
    let report: SiteResult | undefined;
    if (resultFile) {
      report = readResult(resultFile);
      tasks = tasks.filter((t) =>
        [report!.url, report!.finalUrl].includes(t.url),
      );
      if (!tasks.length) throw new Error("No tasks match the owner report URL");
      const spec = join(out, "measured-spec.json");
      writeFileSync(spec, JSON.stringify(report.spec));
      tasks = tasks.map((t) => ({ ...t, specFile: spec }));
    }
    const score = await evaluateAgentTasks(tasks, c, out);
    if (report && resultFile) {
      report.agentReadiness = { ...score, specDigest: digest(report.spec) };
      writeFileSync(resultFile, JSON.stringify(report, null, 2));
      writeFileSync(
        join(resolve(resultFile, ".."), "report.html"),
        renderReport(report),
      );
    }
    console.log(JSON.stringify(score));
    return;
  }
  if (command === "scan") {
    if (!subject || subject.startsWith("--"))
      throw new Error(
        "Usage: lift scan <url> [--config config.json] [--out directory]",
      );
    const dir = resolve(
      arg("--out", `artifacts/fixer/${digest(subject).slice(0, 12)}`)!,
    );
    const result = await evaluateUrl(subject, c, dir, undefined, {
      record: argv.includes("--record"),
      hear: argv.includes("--hear"),
      onProgress: (event) =>
        console.error(JSON.stringify({ url: subject, ...event })),
    });
    writeFileSync(join(dir, "report.html"), renderReport(result));
    writeFileSync(join(dir, "config.json"), JSON.stringify(c, null, 2));
    console.log(
      JSON.stringify({
        url: result.finalUrl,
        gate: result.gate,
        metrics: result.metrics,
        score: result.score,
        timing: result.timing,
        report: join(dir, "report.html"),
      }),
    );
    return;
  }
  if (command === "native") {
    if (!subject)
      throw new Error("Usage: lift native result.json --out directory");
    const result = readResult(resolve(subject));
    const config = loadConfig(
      arg("--config", join(resolve(subject, ".."), "config.json")),
    );
    const { prepareNative } = await import("./native.ts");
    const proof = await prepareNative(
      result,
      config,
      arg("--out", "artifacts/native")!,
    );
    if (proof.bundle.gate?.passed) {
      result.native = {
        directory: resolve(arg("--out", "artifacts/native")!),
        htmlDigest: proof.bundle.htmlDigest,
        csp: proof.bundle.csp,
        specDigest: proof.bundle.specDigest,
        gate: proof.bundle.gate,
      };
      writeFileSync(resolve(subject), JSON.stringify(result, null, 2));
      writeFileSync(
        join(resolve(subject, ".."), "report.html"),
        renderReport(result),
      );
    }
    console.log(
      JSON.stringify({
        gate: proof.bundle.gate,
        metrics: proof.metrics,
        bundle: join(arg("--out", "artifacts/native")!, "native-bundle.json"),
      }),
    );
    return;
  }
  if (command === "vision-samples") {
    const file = arg("--targets");
    if (!file) throw new Error("--targets is required");
    const urls = readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter((x) => x && !x.startsWith("#"));
    const result = await sampleLocalVision(
      urls,
      c,
      arg("--out", "artifacts/vision-samples")!,
      Number(arg("--count", "10")),
      arg("--reuse"),
    );
    console.log(JSON.stringify(result));
    return;
  }
  if (command === "eval") {
    const targets = arg("--targets");
    if (!targets) throw new Error("--targets file is required");
    const urls = readFileSync(targets, "utf8")
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter((x) => x && !x.startsWith("#"));
    if (!urls.length) throw new Error("No target URLs");
    const dir = resolve(arg("--out", "artifacts/fixer-eval")!);
    mkdirSync(dir, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const results: SiteResult[] = [];
    const failures = [];
    try {
      for (const url of urls) {
        try {
          const out = join(dir, digest(url).slice(0, 12));
          const result = await evaluateUrl(url, c, out, browser);
          writeFileSync(join(out, "report.html"), renderReport(result));
          writeFileSync(join(out, "config.json"), JSON.stringify(c, null, 2));
          results.push(result);
        } catch (error) {
          failures.push({
            url,
            error: stripSecretsFromText(
              error instanceof Error
                ? error.message
                : "Scan failed; no success claimed",
            ),
          });
        }
      }
    } finally {
      await browser.close();
    }
    const sum = (
      key:
        | "new_violations_introduced"
        | "patch_count"
        | "worker_cpu_ms_est"
        | "llm_calls",
    ) => results.reduce((n, r) => n + r.metrics[key], 0);
    const judged = results.filter((r) => r.gate.status !== "unstable");
    const object = {
      score:
        (judged.reduce((n, r) => n + r.score, 0) - 100 * failures.length) /
        urls.length,
      metrics: {
        violations_before: results.map((r) => ({
          url: r.url,
          rules: r.metrics.violations_before,
        })),
        violations_after: results.map((r) => ({
          url: r.url,
          rules: r.metrics.violations_after,
        })),
        new_violations_introduced: sum("new_violations_introduced"),
        task_completion:
          results.reduce((n, r) => n + r.metrics.task_completion, 0) /
          urls.length,
        patch_count: sum("patch_count"),
        worker_cpu_ms_est: sum("worker_cpu_ms_est"),
        llm_calls: sum("llm_calls"),
        alt_quality: results.map((r) => ({
          url: r.url,
          quality: r.altQuality,
        })),
        visual_change: results.map((r) => ({
          url: r.url,
          ratio: r.metrics.visual_change,
        })),
        gate_failures: results.filter(
          (r) => r.gate.status !== "unstable" && !r.gate.passed,
        ).length,
        unstable_not_judged: results.filter((r) => r.gate.status === "unstable")
          .length,
        scan_failures: failures,
      },
      results: results.map((r) => ({
        url: r.url,
        gate: r.gate,
        score: r.score,
      })),
    };
    writeFileSync(join(dir, "eval.json"), JSON.stringify(object, null, 2));
    console.log(JSON.stringify(object));
    return;
  }
  if (!subject)
    throw new Error(
      "Usage: lift scan <url> | eval --targets file | report <result.json> | edge <result.json> | export <result.json>",
    );
  const resultFile = resolve(subject),
    r = readResult(resultFile);
  if (command === "report") {
    const savedConfig = arg(
      "--config",
      join(resolve(resultFile, ".."), "config.json"),
    );
    const config = loadConfig(savedConfig);
    // Verify the exact recorded config; newly added default-only tunables can still be used by live recheck.
    const recordedConfig = JSON.parse(readFileSync(savedConfig!, "utf8"));
    if (digest(recordedConfig) !== r.configDigest)
      throw new Error("Report config differs from scanned config");
    const server = await serveReport(
      r,
      config,
      resultFile,
      Number(arg("--port", "4140")),
      Number(arg("--rollout", "10")),
      Number(arg("--watch-ms", "60000")),
    );
    console.log(
      `Owner report ${server.url} · live Flagsmith controls; keep running for rollback watchdog`,
    );
    return;
  }
  if (command === "edge") {
    console.log(
      JSON.stringify(
        await prepareEdge(
          r,
          arg("--out", "artifacts/fixer-edge")!,
          Number(arg("--port", "4141")),
        ),
      ),
    );
    return;
  }
  if (command === "export") {
    const receipt = JSON.parse(
      readFileSync(
        arg("--approval", join(resolve(resultFile, ".."), "approval.json"))!,
        "utf8",
      ),
    );
    const repo = arg("--repo");
    console.log(
      JSON.stringify(
        exportApproved(
          r,
          receipt,
          arg("--out", "artifacts/fixer-export")!,
          repo ? { repo, file: arg("--file", "index.html")! } : undefined,
        ),
      ),
    );
    return;
  }
  throw new Error("Unknown lift command");
}
main().catch((error) => {
  console.error(
    stripSecretsFromText(
      error instanceof Error
        ? error.message
        : "Lift command failed; no success claimed",
    ),
  );
  process.exitCode = 1;
});
