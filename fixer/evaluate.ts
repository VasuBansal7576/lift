import { chromium, type Browser } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { collect, taskProbe, hoverProbe } from "./scan.ts";
import { CrawlPolicy } from "./policy.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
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
    const navigation = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: c.navigationTimeoutMs,
    });
    if (
      !navigation?.ok() ||
      !/text\/html/i.test(navigation.headers()["content-type"] || "")
    )
      throw new Error("Origin did not return successful HTML");
    await page.waitForTimeout(c.settleMs);
    if (!(await page.locator("body").innerText()).trim())
      throw new Error("Empty page; not a successful audit");
    if (
      /^(access denied|just a moment|security check|captcha)/i.test(
        await page.title(),
      )
    )
      throw new Error("Origin challenge page; no successful audit claimed");
    const response = await collect(page, c);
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
    const writer = await writeSpec(
      page,
      before,
      c,
      process.env.LIFT_S2_LLM_CACHE ||
        join(process.env.HOME || output, "Desktop/lift-ops/llm-cache/s2"),
      output,
    );
    const accepted: typeof writer.spec.ops = [];
    // Every candidate passes the shared parser and real runtime backstops on the actual DOM.
    for (const op of writer.spec.ops) {
      const attempt = await applyRuntime(page, { ...writer.spec, ops: [op] });
      if (attempt.ok) accepted.push(op);
      else writer.rejected.push(`${JSON.stringify(op)}: ${attempt.error}`);
    }
    writer.spec.ops = accepted;
    // Recreate the original document, then validate the entire deliverable atomically.
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: c.navigationTimeoutMs,
    });
    await page.waitForTimeout(c.settleMs);
    const freshBefore = await collect(page, c);
    const freshBaseline = await page.screenshot({
      path: join(output, "fresh-baseline.png"),
      animations: "disabled",
    });
    const baselineDrift = visualDiff(
      beforePng,
      freshBaseline,
      c.visualDiffThreshold,
    );
    const applied = await applyRuntime(page, writer.spec);
    await page.waitForTimeout(350);
    const afterResponse = await collect(page, c);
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
    const change = visualDiff(
      freshBaseline,
      afterPng,
      c.visualDiffThreshold,
      join(output, "visual-diff.png"),
    );
    const newCount = Math.max(
      newViolations(before.findings, after.findings),
      newViolations(freshBefore.findings, after.findings),
    );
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
    if (baselineDrift > c.maxVisualChange)
      reasons.push(
        "Page unstable across loads: baseline screenshot drift exceeds visual gate",
      );
    if (newViolations(before.findings, freshBefore.findings) > 0)
      reasons.push(
        "Page axe results changed across loads; repeat scan required",
      );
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
    const score =
      Math.round(
        ((100 * (beforeN - afterN - quality.unverifiedDescriptions)) /
          Math.max(1, beforeN) -
          c.newViolationPenalty * newCount -
          c.visualPenalty * change +
          c.taskWeight * taskCompletion) *
          100,
      ) / 100;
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
      gate: { passed: reasons.length === 0, reasons },
      score,
      artifacts,
    };
    // CPU estimate is deliberately a lower-bound model (patch work happens in-browser), NOT measured Worker CPU.
    result.metrics.worker_cpu_ms_est =
      Math.round(
        (0.5 + Buffer.byteLength(JSON.stringify(result.spec)) / 50000) * 100,
      ) / 100;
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
