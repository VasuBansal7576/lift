import {
  learnFingerprints,
  readLibrary,
  writeLibrary,
} from "./fingerprints.ts";
import { renderTreeAudio, captureReading } from "./hear.ts";
import { profile, timed } from "./profile.ts";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { collect, taskProbe, hoverProbe } from "./scan.ts";
import { CrawlPolicy } from "./policy.ts";
import { installRuntime, applyRuntime } from "./runtime.ts";
import {
  installStableCapture,
  navigateHtml,
  stableAxe,
  sameAxe,
  findingKey,
  controlledVisualDiff,
  nodeInventory,
  newFindingOnNewNode,
} from "./stability.ts";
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
const preparedContexts = new WeakSet<BrowserContext>();
const contextOrigins = new WeakMap<BrowserContext, Set<string>>();
async function evaluateUrlImpl(
  url: string,
  c: FixerConfig,
  outDir: string,
  browser?: Browser,
  options: {
    record?: boolean;
    context?: BrowserContext;
    hear?: boolean;
    onProgress?: (event: {
      stage: string;
      elapsedMs: number;
      findings?: number;
      axeFindings?: number;
      heuristicSuggestions?: number;
      gate?: string;
    }) => void;
  } = {},
): Promise<SiteResult> {
  const started = performance.now();
  const progress = (
    stage: string,
    extra: {
      findings?: number;
      axeFindings?: number;
      heuristicSuggestions?: number;
      gate?: string;
    } = {},
  ) =>
    options.onProgress?.({
      stage,
      elapsedMs: performance.now() - started,
      ...extra,
    });
  mkdirSync(outDir, { recursive: true });
  const output = resolve(outDir);
  const policy = new CrawlPolicy(c);
  await policy.allow(url, false);
  const owned =
    browser ||
    options.context?.browser() ||
    (await chromium.launch({ headless: true }));
  const context =
    options.context ||
    (await owned.newContext({
      viewport: { width: 1280, height: 800 },
      bypassCSP: true,
      serviceWorkers: "block",
      reducedMotion: "reduce",
      ...(options.record === false
        ? {}
        : { recordVideo: { dir: output, size: { width: 1280, height: 800 } } }),
    }));
  const artifacts: Record<string, string> = {};
  let auditPage: Page | undefined;
  let removePolicy: (() => Promise<void>) | undefined;
  try {
    removePolicy = await policy.install(context);
    if (!preparedContexts.has(context)) {
      await installRuntime(context);
      await installStableCapture(context);
      preparedContexts.add(context);
    }
    if (options.context) await context.clearCookies();
    const page = (auditPage = await context.newPage());
    if (options.context) {
      const previous = contextOrigins.get(context) || new Set<string>();
      previous.add(new URL(url).origin);
      for (const state of (await context.storageState()).origins)
        previous.add(state.origin);
      const session = await context.newCDPSession(page);
      try {
        for (const origin of previous)
          await session.send("Storage.clearDataForOrigin", {
            origin,
            storageTypes: "all",
          });
      } finally {
        await session.detach();
      }
      const visited = new Set<string>();
      contextOrigins.set(context, visited);
      page.on("framenavigated", (frame) => {
        try {
          const u = new URL(frame.url());
          if (["http:", "https:"].includes(u.protocol)) visited.add(u.origin);
        } catch {}
      });
    }
    page.setDefaultTimeout(4000);
    await timed("navigation", () => navigateHtml(page, url, c));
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
    progress("barriers", {
      findings: response.findings.length,
      axeFindings: response.findings.filter((f) => f.source === "axe").length,
      heuristicSuggestions: response.findings.filter(
        (f) => f.source === "heuristic",
      ).length,
    });
    response.findings.push(
      ...(await timed("heuristics_hover", () => hoverProbe(page, c))),
    );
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
    if (options.record !== false)
      await caption(
        "BEFORE · Read-only task probes; no forms submitted or controls activated",
      );
    const beforeProbe = await timed("task_probes", () =>
      taskProbe(page, c, options.record === false ? undefined : caption),
    );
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
      await timed("navigation", () => navigateHtml(page, url, c));
      const stable = await stableAxe(page, c);
      axeStable = axeStable && stable.stable;
      freshBefore = stable.snapshot;
      baselines.push(
        await page.screenshot({
          path: join(output, `baseline-${i + 1}.png`),
          animations: "disabled",
        }),
      );
    }
    // Repeated-load changes get one further untreated sample; a moving axe target is
    // not evidence of a patch regression, but cannot approve traffic either.
    if (!sameAxe(response.findings, freshBefore.findings)) {
      const previous = freshBefore;
      await timed("navigation", () => navigateHtml(page, url, c));
      const stable = await stableAxe(page, c);
      freshBefore = stable.snapshot;
      axeStable =
        axeStable &&
        stable.stable &&
        sameAxe(previous.findings, freshBefore.findings);
      baselines.push(
        await page.screenshot({
          path: join(output, "baseline-repeat.png"),
          animations: "disabled",
        }),
      );
    }
    const untreatedVisual = controlledVisualDiff(
      { images: baselines, threshold: c.visualDiffThreshold },
      baselines.at(-1)!,
    );
    const beforeProbeChanging = beforeProbe.findings.some(
      (f) => f.rule === "probe-semantics-changing",
    );
    const canGenerate =
      !beforeProbeChanging &&
      axeStable &&
      untreatedVisual.maskedPixels <= c.maxVisualChange;
    const writer = canGenerate
      ? await timed("spec_building", () =>
          writeSpec(
            page,
            {
              ...before,
              ...freshBefore,
              findings: [...freshBefore.findings, ...beforeProbe.findings],
            },
            c,
            process.env.LIFT_LLM_CACHE ||
              process.env.LIFT_S2_LLM_CACHE ||
              join(process.env.HOME || output, "Desktop/lift-ops/llm-cache/s2"),
            output,
          ),
        )
      : {
          spec: {
            id: `unstable-${digest(url).slice(0, 20)}`,
            version: 0 as const,
            ops: [] as import("../shared/patch-spec.ts").PatchOp[],
          },
          pending: [
            "No candidate generated: untreated controls remained unstable",
          ],
          rejected: [] as string[],
          evidence: [],
          visionSamples: [],
          llmCalls: 0,
          writer: "not generated: untreated page unstable",
        };
    // Runtime checks each node atomically. Keyboard candidates additionally run axe
    // on the rendered node before/after; discard candidates that add a finding.
    const accepted: typeof writer.spec.ops = [];
    for (const op of writer.spec.ops) {
      const attempt = await applyRuntime(page, {
        ...writer.spec,
        id: writer.spec.id + "-probe-" + accepted.length,
        ops: [op],
      });
      if (attempt.ok) {
        if (
          ["promoteToControl", "makeFocusable", "bindEnterToClick"].includes(
            op.op,
          )
        ) {
          const checked = await collect(page, c, {
            evidence: false,
            include: "selector" in op ? op.selector : undefined,
          });
          if (newViolations(freshBefore.findings, checked.findings)) {
            writer.rejected.push(
              `${JSON.stringify(op)}: rendered keyboard verification added axe findings`,
            );
            await timed("navigation", () => navigateHtml(page, url, c));
            continue;
          }
        }
        accepted.push(op);
      } else writer.rejected.push(`${JSON.stringify(op)}: ${attempt.error}`);
    }
    writer.spec.ops = accepted;
    progress("candidate", { findings: writer.spec.ops.length });
    // Deliver and verify the exact combined spec on a clean, untreated document.
    await timed("navigation", () => navigateHtml(page, url, c));
    const finalControl = await stableAxe(page, c);
    axeStable =
      axeStable &&
      finalControl.stable &&
      sameAxe(freshBefore.findings, finalControl.snapshot.findings);
    freshBefore = finalControl.snapshot;
    baselines.push(
      await page.screenshot({
        path: join(output, "fresh-baseline.png"),
        animations: "disabled",
      }),
    );
    const listenTarget = writer.spec.ops.find(
      (op) =>
        op.op === "setAttribute" && ["aria-label", "alt"].includes(op.name),
    );
    const listenSelector =
      listenTarget && "selector" in listenTarget
        ? listenTarget.selector
        : undefined;
    const beforeReading = options.hear
      ? await captureReading(page, listenSelector)
      : beforeProbe.reading;
    await nodeInventory(page);
    const applied = await applyRuntime(page, writer.spec);
    await page.waitForTimeout(350);
    const stableAfter = await timed("gate_rescan", () => stableAxe(page, c));
    const afterResponse = stableAfter.snapshot;
    axeStable = axeStable && stableAfter.stable;
    afterResponse.findings.push(
      ...(await timed("heuristics_hover", () => hoverProbe(page, c))),
    );
    artifacts.after = "after.png";
    const afterPng = await page.screenshot({
      path: join(output, artifacts.after),
      animations: "disabled",
    });
    if (options.record !== false)
      await caption(
        "AFTER · " +
          (applied.ok
            ? "Guarded patch applied"
            : "Runtime rejected patch; original page retained"),
      );
    const afterProbe = await timed("task_probes", () =>
      taskProbe(page, c, options.record === false ? undefined : caption),
    );
    if (options.record !== false) await page.waitForTimeout(600);
    await page.evaluate(() =>
      document.getElementById("lift-audit-caption")?.remove(),
    );
    const after: ScanSnapshot = {
      ...afterResponse,
      ...afterProbe,
      findings: [...afterResponse.findings, ...afterProbe.findings],
    };
    const visual = controlledVisualDiff(
      { images: baselines, threshold: c.visualDiffThreshold },
      afterPng,
      join(output, "visual-diff.png"),
    );
    const change = visual.change;
    const baselineKeys = new Set(freshBefore.findings.map(findingKey));
    const newFindings = afterResponse.findings.filter(
      (f) => f.source === "axe" && !baselineKeys.has(findingKey(f)),
    );
    const dynamicNodes = await newFindingOnNewNode(page, newFindings);
    const unstable =
      beforeProbeChanging ||
      afterProbe.findings.some((f) => f.rule === "probe-semantics-changing") ||
      !axeStable ||
      dynamicNodes ||
      visual.maskedPixels > c.maxVisualChange;
    const newCount = unstable
      ? 0
      : newViolations(freshBefore.findings, after.findings);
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
    if (unstable)
      reasons.push(
        "Page unstable, not judged: untreated variability, asynchronous probe changes or newly inserted live nodes; repeat scan required",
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
    const score = unstable
      ? 0
      : Math.round(
          ((100 * (beforeN - afterN - quality.unverifiedDescriptions)) /
            Math.max(1, beforeN) -
            c.newViolationPenalty * newCount -
            c.visualPenalty * change +
            c.taskWeight * taskCompletion) *
            100,
        ) / 100;
    const candidatePatchCount = writer.spec.ops.length;
    if (unstable || reasons.length) {
      writeFileSync(
        join(output, "candidate-spec.json"),
        JSON.stringify(writer.spec, null, 2),
      );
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
      gate: {
        passed: reasons.length === 0,
        reasons,
        status: unstable ? "unstable" : reasons.length ? "blocked" : "passed",
      },
      stability: {
        baselineDrift: visual.baselineDrift,
        maskedPixels: visual.maskedPixels,
        samples: baselines.length,
        axeStable,
      },
      score,
      artifacts,
    };
    const reuse = "fingerprints" in writer ? writer.fingerprints : undefined;
    if (c.fingerprints?.enabled && reuse) {
      const library = readLibrary(c.fingerprints.path);
      const learned = c.fingerprints.learn
        ? learnFingerprints(
            {
              url: result.finalUrl,
              spec: result.spec,
              before: finalControl.snapshot,
              after: afterResponse,
              evidence: acceptedEvidence,
              config: c,
              gatePassed: result.gate.passed,
            },
            library,
          )
        : library;
      if (learned.entries.length !== library.entries.length)
        writeLibrary(c.fingerprints.path, learned);
      const { matchedOps, ...metrics } = reuse;
      result.fingerprints = {
        ...metrics,
        gatedHits: matchedOps.filter((op) =>
          result.spec.ops.some((approved) => digest(op) === digest(approved)),
        ).length,
        learnedEntries: learned.entries.length - library.entries.length,
      };
    }
    progress("gate", { gate: result.gate.status });
    if (options.hear) {
      const afterReading = result.gate.passed
        ? await captureReading(page, listenSelector)
        : undefined;
      result.before.reading = beforeReading;
      if (afterReading) result.after.reading = afterReading;
      const beforeClip = await timed("audio", () =>
        renderTreeAudio(beforeReading, output, "before"),
      );
      const afterClip = result.gate.passed
        ? await timed("audio", () =>
            renderTreeAudio(afterReading!, output, "after"),
          )
        : undefined;
      result.hear = {
        label:
          "Synthetic screen-reader reading of this page's accessibility tree",
        before: beforeClip,
        after: afterClip,
      };
    }
    // CPU estimate is deliberately a lower-bound model (patch work happens in-browser), NOT measured Worker CPU.
    result.metrics.worker_cpu_ms_est =
      Math.round(
        (0.5 + Buffer.byteLength(JSON.stringify(result.spec)) / 50000) * 100,
      ) / 100;
    if (unstable && candidatePatchCount) {
      // Candidate preview was confined to this isolated audit context. Restore the
      // original document before closing; no approved/servable op survives.
      await timed("navigation", () => navigateHtml(page, url, c));
    }
    await page.close();
    const video = await page.video()?.path();
    if (!options.context) await context.close();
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
    await auditPage?.close().catch(() => {});
    if (options.context) await removePolicy?.();
    if (!options.context) await context.close();
    if (!browser && !options.context) await owned.close();
  }
}
export function readResult(path: string): SiteResult {
  return JSON.parse(readFileSync(path, "utf8"));
}

export async function evaluateUrl(
  ...args: Parameters<typeof evaluateUrlImpl>
): Promise<SiteResult> {
  const { value, data } = await profile(() => evaluateUrlImpl(...args));
  value.timing = data;
  writeFileSync(
    join(resolve(args[2]), "result.json"),
    JSON.stringify(value, null, 2),
  );
  return value;
}
