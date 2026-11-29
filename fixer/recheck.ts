import { sha256, specHash } from "../edge/lib/native.js";
import { chromium } from "@playwright/test";
import type { FixerConfig, SiteResult } from "./types.ts";
import { CrawlPolicy } from "./policy.ts";
import { collect, taskProbe } from "./scan.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
import { newViolations } from "./evaluate.ts";
import {
  installStableCapture,
  navigateHtml,
  stableAxe,
  sameAxe,
  controlledVisualDiff,
  nodeInventory,
  newFindingOnNewNode,
  findingKey,
} from "./stability.ts";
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
    const response = await navigateHtml(p, result.finalUrl, c);
    if (
      result.native &&
      (!result.native.gate.passed ||
        result.native.specDigest !== (await specHash(result.spec)) ||
        result.native.htmlDigest !== (await sha256(await response!.body())) ||
        result.native.csp !==
          (response!.headers()["content-security-policy"] || ""))
    )
      return {
        passed: false,
        reason:
          "Native source/spec/policy changed; repeat native gate required",
      };
    let control = await stableAxe(p, c);
    let stable = control.stable;
    images.push(await p.screenshot({ animations: "disabled" }));
    for (let i = 1; i < c.baselineSamples; i++) {
      await navigateHtml(p, result.finalUrl, c);
      const next = await stableAxe(p, c);
      stable =
        stable &&
        next.stable &&
        sameAxe(control.snapshot.findings, next.snapshot.findings);
      control = next;
      images.push(await p.screenshot({ animations: "disabled" }));
    }
    const before = control.snapshot;
    const beforeProbe = await taskProbe(p, c),
      beforeTasks = beforeProbe.tasks;
    if (beforeProbe.findings.some((f) => f.rule === "probe-semantics-changing"))
      return {
        passed: false,
        reason: "Asynchronous control probe changes; repeat live gate required",
      };
    await p.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo(0, 0);
    });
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
    const afterProbe = await taskProbe(p, c),
      afterTasks = afterProbe.tasks;
    if (afterProbe.findings.some((f) => f.rule === "probe-semantics-changing"))
      return {
        passed: false,
        reason:
          "Asynchronous repaired probe changes; repeat live gate required",
      };
    if (
      Object.entries(beforeTasks).some(
        ([key, t]) =>
          t.status === "passed" &&
          afterTasks[key as keyof typeof afterTasks].status !== "passed",
      )
    )
      return { passed: false, reason: "Read-only task probe regressed" };
    const baseline = new Set(before.findings.map(findingKey));
    const inserted = await newFindingOnNewNode(
      p,
      after.findings.filter(
        (f) => f.source === "axe" && !baseline.has(findingKey(f)),
      ),
    );
    const visual = controlledVisualDiff(
      { images, threshold: c.visualDiffThreshold },
      b,
    );
    if (
      !stable ||
      !checked.stable ||
      inserted ||
      visual.maskedPixels > c.maxVisualChange
    )
      return {
        passed: false,
        reason: "Page unstable, not judged; repeat live recheck required",
      };
    if (newViolations(before.findings, after.findings))
      return { passed: false, reason: "New automated rule/node violations" };
    if (visual.change > c.maxVisualChange)
      return {
        passed: false,
        reason: "Visual gate exceeded measured untreated drift",
      };
    return {
      passed: true,
      reason: "Live runtime, axe and screenshot gates passed",
    };
  } finally {
    await browser.close();
  }
}
