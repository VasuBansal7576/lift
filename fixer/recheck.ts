import { chromium } from "@playwright/test";
import type { FixerConfig, SiteResult } from "./types.ts";
import { CrawlPolicy } from "./policy.ts";
import { collect, taskProbe } from "./scan.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
import { newViolations } from "./evaluate.ts";
import { installStableCapture, navigateHtml, stableAxe, sameAxe, controlledVisualDiff, nodeInventory, newFindingOnNewNode, findingKey } from "./stability.ts";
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
      reducedMotion: "reduce",
    });
    await policy.install(context);
    await installRuntime(context);
    await installStableCapture(context);
    const p = await context.newPage();
    const images: Buffer[] = [];
    let control = await (async () => { await navigateHtml(p, result.finalUrl, c); return stableAxe(p, c); })();
    let stable = control.stable;
    images.push(await p.screenshot({ animations: "disabled" }));
    for (let i = 1; i < c.baselineSamples; i++) {
      await navigateHtml(p, result.finalUrl, c);
      const next = await stableAxe(p, c);
      stable = stable && next.stable && sameAxe(control.snapshot.findings, next.snapshot.findings);
      control = next;
      images.push(await p.screenshot({ animations: "disabled" }));
    }
    const before = control.snapshot;
    const beforeTasks = (await taskProbe(p, c)).tasks;
    await p.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
    images.push(await p.screenshot({ animations: "disabled" }));
    await nodeInventory(p);
    const applied = await applyRuntime(p, result.spec);
    await p.waitForTimeout(350);
    if (!applied.ok)
      return { passed: false, reason: "Runtime rejected approved spec" };
    const checked = await stableAxe(p, c);
    const after = checked.snapshot;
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
    const baseline = new Set(before.findings.map(findingKey));
    const inserted = await newFindingOnNewNode(p, after.findings.filter(f => f.source === "axe" && !baseline.has(findingKey(f))));
    const visual = controlledVisualDiff({ images, threshold: c.visualDiffThreshold }, b);
    if (!stable || !checked.stable || inserted || visual.maskedPixels > c.maxVisualChange)
      return { passed: false, reason: "Page unstable, not judged; repeat live recheck required" };
    if (newViolations(before.findings, after.findings))
      return { passed: false, reason: "New automated rule/node violations" };
    if (visual.change > c.maxVisualChange)
      return { passed: false, reason: "Visual gate exceeded measured untreated drift" };
    return {
      passed: true,
      reason: "Live runtime, axe and screenshot gates passed",
    };
  } finally {
    await browser.close();
  }
}
