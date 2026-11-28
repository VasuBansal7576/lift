import { chromium, type Browser } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { collect, taskProbe, hoverProbe } from "./scan.ts";
import { CrawlPolicy } from "./policy.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
import { installStableCapture, navigateHtml, stableAxe, sameAxe, findingKey, controlledVisualDiff, nodeInventory, newFindingOnNewNode } from "./stability.ts";
import { altQuality } from "./alt-quality.ts";
import { residualReasons } from "./residuals.ts";
import { digest, writeSpec } from "./writer.ts";
import type {
  Barrier,
  Finding,
  FixerConfig,
  SiteResult,
  ScanSnapshot,
} from "./types.ts";
export const counts = (findings: Finding[]) =>
  findings.reduce<Record<string, number>>(
    (a, f) => ((a[f.rule] = (a[f.rule] || 0) + 1), a),
    {},
  );
export function barrierCounts(findings: Finding[]) {
  const a: Record<Barrier, number> = {
    blind_sr: 0,
    low_vision: 0,
    keyboard_motor: 0,
    cognitive: 0,
  };
  for (const f of findings) for (const g of f.groups) a[g]++;
  return a;
}
export function newViolations(before: Finding[], after: Finding[]): number {
  const keys = new Set(
    before
      .filter((f) => f.source === "axe")
      .map((f) => `${f.rule}|${f.selector}`),
  );
  return after.filter(
    (f) => f.source === "axe" && !keys.has(`${f.rule}|${f.selector}`),
  ).length;
}
export function visualDiff(
  a: Buffer,
  b: Buffer,
  threshold: number,
  out?: string,
): number {
  const x = PNG.sync.read(a),
    y = PNG.sync.read(b);
  if (x.width !== y.width || x.height !== y.height) return 1;
  const diff = new PNG({ width: x.width, height: x.height });
  const n = pixelmatch(x.data, y.data, diff.data, x.width, x.height, {
    threshold,
  });
  if (out) writeFileSync(out, PNG.sync.write(diff));
  return n / (x.width * x.height);
}
export async function evaluateUrl(
  url: string,
  c: FixerConfig,
  outDir: string,
  browser?: Browser,
  options: { record?: boolean } = {},
): Promise<SiteResult> {
  mkdirSync(outDir, { recursive: true });
  const output = resolve(outDir);
  const policy = new CrawlPolicy(c);
  await policy.allow(url, false);
  const owned = browser || (await chromium.launch({ headless: true }));
  const context = await owned.newContext({
    viewport: { width: 1280, height: 800 },
    bypassCSP: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    ...(options.record === false
      ? {}
      : { recordVideo: { dir: output, size: { width: 1280, height: 800 } } }),
  });
  const artifacts: Record<string, string> = {};
  try {
    await policy.install(context);
    await installRuntime(context);
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    await installStableCapture(context);
    await navigateHtml(page, url, c);
    if (!(await page.locator("body").innerText()).trim())
      throw new Error("Empty page; not a successful audit");
    if (
      /^(access denied|just a moment|security check|captcha)/i.test(
        await page.title(),
      )
    )
      throw new Error("Origin challenge page; no successful audit claimed");
    const initial = await stableAxe(page, c);
    const response = initial.snapshot;
    response.findings.push(...(await hoverProbe(page, c)));
    artifacts.before = "before.png";
    const beforePng = await page.screenshot({
      path: join(output, artifacts.before),
      animations: "disabled",
    });
    const caption = async (text: string) => {
      await page.evaluate((text) => {
        let el = document.getElementById("lift-audit-caption");
        if (!el) {
          el = document.createElement("div");
          el.id = "lift-audit-caption";
          el.setAttribute("data-recorder-caption", "true");
          document.body.append(el);
        }
        el.textContent = "LIFT AUDIT RECORDING · " + text;
        el.style.cssText =
          "position:fixed;bottom:0;left:0;right:0;z-index:2147483647;background:#101828;color:#fff;font:18px/1.5 system-ui;padding:16px;border-top:3px solid #9bf5c9;pointer-events:none";
      }, text);
    };
    await caption(
      "BEFORE · Read-only task probes; no forms submitted or controls activated",
    );
    const beforeProbe = await taskProbe(page, c, caption);
    await page.evaluate(() =>
      document.getElementById("lift-audit-caption")?.remove(),
    );
    const before: ScanSnapshot = {
      ...response,
      ...beforeProbe,
      findings: [...response.findings, ...beforeProbe.findings],
    };
    const baselines = [beforePng];
    let freshBefore = response;
    let axeStable = initial.stable;
    for (let i = 1; i < c.baselineSamples; i++) {
      await navigateHtml(page, url, c);
      const stable = await stableAxe(page, c);
      axeStable = axeStable && stable.stable;
      freshBefore = stable.snapshot;
      baselines.push(await page.screenshot({ path: join(output, `baseline-${i + 1}.png`), animations: "disabled" }));
    }
    // Repeated-load changes get one further untreated sample; a moving axe target is
    // not evidence of a patch regression, but cannot approve traffic either.
    if (!sameAxe(response.findings, freshBefore.findings)) {
      const previous = freshBefore;
      await navigateHtml(page, url, c);
      const stable = await stableAxe(page, c);
      freshBefore = stable.snapshot;
      axeStable = axeStable && stable.stable && sameAxe(previous.findings, freshBefore.findings);
      baselines.push(await page.screenshot({ path: join(output, "baseline-repeat.png"), animations: "disabled" }));
    }
    const untreatedVisual = controlledVisualDiff({ images: baselines, threshold: c.visualDiffThreshold }, baselines.at(-1)!);
    const canGenerate = axeStable && untreatedVisual.maskedPixels <= c.maxVisualChange;
    const writer = canGenerate ? await writeSpec(
      page,
      { ...before, ...freshBefore, findings: [...freshBefore.findings, ...beforeProbe.findings] },
      c,
      process.env.LIFT_S2_LLM_CACHE ||
        join(process.env.HOME || output, "Desktop/lift-ops/llm-cache/s2"),
      output,
    ) : {
      spec: { id: `unstable-${digest(url).slice(0, 20)}`, version: 0 as const, ops: [] as import("../shared/patch-spec.ts").PatchOp[] },
      pending: ["No candidate generated: untreated controls remained unstable"], rejected: [] as string[],
      evidence: [], visionSamples: [], llmCalls: 0, writer: "not generated: untreated page unstable",
    };
    // Runtime checks each node atomically. Keyboard candidates additionally run axe
    // on the rendered node before/after; discard candidates that add a finding.
    const accepted: typeof writer.spec.ops = [];
    for (const op of writer.spec.ops) {
      const attempt = await applyRuntime(page, { ...writer.spec, id: writer.spec.id + "-probe-" + accepted.length, ops: [op] });
      if (attempt.ok) {
        if (["promoteToControl", "makeFocusable", "bindEnterToClick"].includes(op.op)) {
          const checked = await collect(page, c);
          if (newViolations(freshBefore.findings, checked.findings)) {
            writer.rejected.push(`${JSON.stringify(op)}: rendered keyboard verification added axe findings`);
            await navigateHtml(page, url, c);
            continue;
          }
        }
        accepted.push(op);
      } else writer.rejected.push(`${JSON.stringify(op)}: ${attempt.error}`);
    }
    writer.spec.ops = accepted;
    // Deliver and verify the exact combined spec on a clean, untreated document.
    await navigateHtml(page, url, c);
    const finalControl = await stableAxe(page, c);
    axeStable = axeStable && finalControl.stable && sameAxe(freshBefore.findings, finalControl.snapshot.findings);
    freshBefore = finalControl.snapshot;
    baselines.push(await page.screenshot({ path: join(output, "fresh-baseline.png"), animations: "disabled" }));
    await nodeInventory(page);
    const applied = await applyRuntime(page, writer.spec);
    await page.waitForTimeout(350);
    const stableAfter = await stableAxe(page, c);
    const afterResponse = stableAfter.snapshot;
    axeStable = axeStable && stableAfter.stable;
    afterResponse.findings.push(...(await hoverProbe(page, c)));
    artifacts.after = "after.png";
    const afterPng = await page.screenshot({
      path: join(output, artifacts.after),
      animations: "disabled",
    });
    await caption(
      "AFTER · " +
        (applied.ok
          ? "Guarded patch applied"
          : "Runtime rejected patch; original page retained"),
    );
    const afterProbe = await taskProbe(page, c, caption);
    await page.waitForTimeout(600);
    await page.evaluate(() =>
      document.getElementById("lift-audit-caption")?.remove(),
    );
    const after: ScanSnapshot = {
      ...afterResponse,
      ...afterProbe,
      findings: [...afterResponse.findings, ...afterProbe.findings],
    };
    const visual = controlledVisualDiff({ images: baselines, threshold: c.visualDiffThreshold }, afterPng, join(output, "visual-diff.png"));
    const change = visual.change;
    const baselineKeys = new Set(freshBefore.findings.map(findingKey));
    const newFindings = afterResponse.findings.filter(f => f.source === "axe" && !baselineKeys.has(findingKey(f)));
    const dynamicNodes = await newFindingOnNewNode(page, newFindings);
    const unstable = !axeStable || dynamicNodes || visual.maskedPixels > c.maxVisualChange;
    const newCount = unstable ? 0 : newViolations(freshBefore.findings, after.findings);
    const eligible = Object.values(after.tasks).filter(
      (t) => t.status !== "not_applicable",
    );
    const taskCompletion = eligible.length
      ? eligible.filter((t) => t.completed).length / eligible.length
      : 0;
    const reasons: string[] = [];
    if (
      Object.entries(before.tasks).some(
        ([key, task]) =>
          task.status === "passed" &&
          after.tasks[key as keyof typeof after.tasks].status !== "passed",
      )
    )
      reasons.push("A read-only task probe regressed");
    if (!applied.ok)
      reasons.push("Runtime rejected combined spec: " + applied.error);
    if (newCount) reasons.push(`${newCount} new axe node/rule violations`);
    if (change > c.maxVisualChange)
      reasons.push("Screenshot change exceeds configured visual gate");
    if (unstable) reasons.push("Page unstable, not judged: untreated variability or newly inserted live nodes; repeat scan required");
    const beforeN = before.findings.filter((f) => f.source === "axe").length,
      afterN = after.findings.filter((f) => f.source === "axe").length;
    const acceptedEvidence = (applied.ok ? writer.evidence : []).filter((e) =>
      writer.spec.ops.some(
        (o) =>
          o.op === "setAttribute" &&
          o.selector === e.selector &&
          o.name === e.attribute &&
          o.value === e.value,
      ),
    );
    const quality = altQuality(before, after, acceptedEvidence);
    const score = unstable ? 0 :
      Math.round(
        ((100 * (beforeN - afterN - quality.unverifiedDescriptions)) /
          Math.max(1, beforeN) -
          c.newViolationPenalty * newCount -
          c.visualPenalty * change +
          c.taskWeight * taskCompletion) *
          100,
      ) / 100;
    const candidatePatchCount = writer.spec.ops.length;
    if (unstable || reasons.length) {
      writeFileSync(join(output, "candidate-spec.json"), JSON.stringify(writer.spec, null, 2));
      artifacts.candidateSpec = "candidate-spec.json";
      writer.spec = { ...writer.spec, ops: [] };
      acceptedEvidence.length = 0;
    }
    const result: SiteResult = {
      url,
      finalUrl: page.url(),
      scannedAt: new Date().toISOString(),
      configDigest: digest(c),
      spec: writer.spec,
      writer: writer.writer,
      llmCalls: writer.llmCalls,
      before,
      after,
      rejected: writer.rejected,
      visionSamples: writer.visionSamples,
      altQuality: quality,
      patchEvidence: acceptedEvidence,
      candidatePatchCount,
      residuals: await residualReasons(
        page,
        after,
        writer.rejected,
        writer.pending,
        writer.evidence,
      ),
      pending: [
        ...writer.pending,
        ...(policy.blocked.length
          ? [
              `${policy.blocked.length} non-read-only requests blocked; application may differ from a normal session`,
            ]
          : []),
      ],
      metrics: {
        violations_before: counts(before.findings),
        violations_after: counts(after.findings),
        barriers_before: barrierCounts(before.findings),
        barriers_after: barrierCounts(after.findings),
        new_violations_introduced: newCount,
        task_completion: taskCompletion,
        patch_count: writer.spec.ops.length,
        worker_cpu_ms_est: 0,
        llm_calls: writer.llmCalls,
        visual_change: change,
      },
      gate: { passed: reasons.length === 0, reasons, status: unstable ? "unstable" : reasons.length ? "blocked" : "passed" },
      stability: { baselineDrift: visual.baselineDrift, maskedPixels: visual.maskedPixels, samples: baselines.length, axeStable },
      score,
      artifacts,
    };
    // CPU estimate is deliberately a lower-bound model (patch work happens in-browser), NOT measured Worker CPU.
    result.metrics.worker_cpu_ms_est =
      Math.round(
        (0.5 + Buffer.byteLength(JSON.stringify(result.spec)) / 50000) * 100,
      ) / 100;
    if (unstable && candidatePatchCount) {
      // Candidate preview was confined to this isolated audit context. Restore the
      // original document before closing; no approved/servable op survives.
      await navigateHtml(page, url, c);
    }
    await page.close();
    const video = await page.video()?.path();
    await context.close();
    if (video) artifacts.recording = video.split("/").pop()!;
    writeFileSync(join(output, "result.json"), JSON.stringify(result, null, 2));
    writeFileSync(
      join(output, "spec.json"),
      JSON.stringify(result.spec, null, 2),
    );
    writeFileSync(join(output, "before-tree.txt"), before.tree);
    writeFileSync(join(output, "after-tree.txt"), after.tree);
    return result;
  } finally {
    await context.close();
    if (!browser) await owned.close();
  }
}
export function readResult(path: string): SiteResult {
  return JSON.parse(readFileSync(path, "utf8"));
}
