import { chromium, type Page } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { collect } from "../fixer/scan.ts";
import { fallbackOps, limitRepairOps } from "../fixer/rules.ts";
import { newViolations } from "../fixer/evaluate.ts";
import { installRuntime, applyRuntime } from "../fixer/runtime.ts";
import { CrawlPolicy } from "../fixer/policy.ts";
import { parsePatchSpec } from "../shared/patch-spec.ts";
import type { FixerConfig, ScanSnapshot } from "../fixer/types.ts";
import {
  runTask,
  validateTasks,
  scoreTasks,
  type AgentReadyScore,
} from "./tasks.ts";
export async function repairForAgent(
  page: Page,
  c: FixerConfig,
  specFile?: string,
) {
  const before = await collect(page, c);
  const spec = specFile
    ? JSON.parse(readFileSync(specFile, "utf8"))
    : {
        id: "agent-local-rules",
        version: 0,
        ops: limitRepairOps(fallbackOps(
          { ...before, tasks: {}, tree: "" } as ScanSnapshot,
          c,
        ).ops, c.maxPatches),
      };
  const parsed = parsePatchSpec(spec);
  if (!parsed.ok) throw new Error("Agent spec rejected: " + parsed.error);
  for (const op of parsed.spec.ops) if (op.op === "injectCSS") delete op.css;
  if (!specFile) {
    const accepted: typeof parsed.spec.ops = [];
    for (const op of parsed.spec.ops) {
      const trial = await applyRuntime(
        page,
        { ...parsed.spec, ops: [...accepted, op] },
        { trial: true },
      );
      if (trial.ok) accepted.push(op);
    }
    parsed.spec.ops = accepted;
  }
  const result = await applyRuntime(page, parsed.spec);
  const after = await collect(page, c);
  if (!result.ok || newViolations(before.findings, after.findings)) {
    await page.reload({ waitUntil: "domcontentloaded" });
    return false;
  }
  return true;
}
export async function evaluateAgentTasks(
  raw: unknown,
  c: FixerConfig,
  out: string,
): Promise<AgentReadyScore> {
  const tasks = validateTasks(raw),
    rows: AgentReadyScore["tasks"] = [];
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const task of tasks) {
      const outcomes = [];
      for (const repaired of [false, true]) {
        const policy = new CrawlPolicy({ ...c, allowLocal: !!task.localDemo });
        const context = await browser.newContext({
          bypassCSP: true,
          serviceWorkers: "block",
        });
        try {
          await policy.allow(task.url, false);
          await policy.install(context);
          await installRuntime(context);
          // Even loopback manifests cannot write once redirected to public origin.
          await context.route("**/*", async (route) => {
            const req = route.request();
            if (
              task.localDemo &&
              !["GET", "HEAD"].includes(req.method()) &&
              new URL(req.url()).origin !== new URL(task.url).origin
            )
              return route.abort();
            return route.fallback();
          });
          const page = await context.newPage();
          await page.goto(task.url, {
            waitUntil: "domcontentloaded",
            timeout: c.navigationTimeoutMs,
          });
          await page.waitForTimeout(c.settleMs);
          const repair = async () => {
            await page.waitForTimeout(200);
            if (repaired) await repairForAgent(page, c, task.specFile);
          };
          await repair();
          const outcome = await runTask(page, task, repair);
          const screenshot = `task-${rows.length + 1}-${repaired ? "after" : "before"}.png`;
          try {
            await page.screenshot({
              path: join(out, screenshot),
              animations: "disabled",
            });
            outcome.screenshot = screenshot;
          } catch {
            /* Screenshot failure never changes a measured task outcome. */
          }
          outcomes.push(outcome);
        } catch {
          outcomes.push({
            success: false,
            stepsCompleted: 0,
            evidence: [
              "Navigation, crawl policy or safety evaluation failed; no completed task claimed.",
            ],
          });
        } finally {
          await context.close();
        }
      }
      rows.push({
        name: task.name,
        url: task.url,
        repair: task.specFile
          ? "Owner-supplied declarative spec; runtime + axe gated"
          : "Shared deterministic fixer rules; runtime + axe gated",
        before: outcomes[0],
        after: outcomes[1],
      });
    }
  } finally {
    await browser.close();
  }
  const score = scoreTasks(rows);
  writeFileSync(
    join(out, "agent-readiness.json"),
    JSON.stringify(score, null, 2),
  );
  return score;
}
