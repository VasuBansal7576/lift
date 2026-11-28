import { chromium } from "@playwright/test";
import type { FixerConfig, SiteResult } from "./types.ts";
import { CrawlPolicy } from "./policy.ts";
import { collect, taskProbe } from "./scan.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
import { newViolations, visualDiff } from "./evaluate.ts";
export async function recheck(
  result: SiteResult,
  c: FixerConfig,
): Promise<{ passed: boolean; reason: string }> {
  const policy = new CrawlPolicy(c);
  await policy.allow(result.finalUrl, false);
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      bypassCSP: true,
      serviceWorkers: "block",
    });
    await policy.install(context);
    await installRuntime(context);
    const p = await context.newPage();
    await p.goto(result.finalUrl, {
      waitUntil: "domcontentloaded",
      timeout: c.navigationTimeoutMs,
    });
    await p.waitForTimeout(c.settleMs);
    const before = await collect(p, c);
    await p.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo(0, 0);
    });
    const a = await p.screenshot({ animations: "disabled" });
    const beforeTasks = (await taskProbe(p, c)).tasks;
    const applied = await applyRuntime(p, result.spec);
    await p.waitForTimeout(350);
    if (!applied.ok)
      return { passed: false, reason: "Runtime rejected approved spec" };
    const after = await collect(p, c);
    await p.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo(0, 0);
    });
    const b = await p.screenshot({ animations: "disabled" });
    const afterTasks = (await taskProbe(p, c)).tasks;
    if (
      Object.entries(beforeTasks).some(
        ([key, t]) =>
          t.status === "passed" &&
          afterTasks[key as keyof typeof afterTasks].status !== "passed",
      )
    )
      return { passed: false, reason: "Read-only task probe regressed" };
    if (newViolations(before.findings, after.findings))
      return { passed: false, reason: "New automated rule/node violations" };
    if (visualDiff(a, b, c.visualDiffThreshold) > c.maxVisualChange)
      return { passed: false, reason: "Visual gate exceeded" };
    return {
      passed: true,
      reason: "Live runtime, axe and screenshot gates passed",
    };
  } finally {
    await browser.close();
  }
}
