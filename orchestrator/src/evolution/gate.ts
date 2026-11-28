import { contrastIssues } from "./contrast.ts";
import type { Browser, Page } from "@playwright/test";
import type { PatchSpec } from "../../../shared/patch-spec.ts";
import type { AxeSummary, GateResult } from "../types.ts";
import { runAxe } from "../browser.ts";
import type { EventLog } from "../log.ts";
import type { EvolutionConfig, EvolutionTarget } from "./config.ts";
import { applyOnSurface, installRuntime, openTask } from "./surface.ts";
import { runTaskPersona } from "./personas.ts";
import type { EvolutionCandidate } from "./mutator.ts";

export interface GateMeasurement {
  axe: AxeSummary;
  issues: string[];
  keyboardCompleted: boolean;
}
export interface EvolutionGateResult extends GateResult {
  measurement: GateMeasurement;
  baselineMeasurement: GateMeasurement;
  lineage: EvolutionCandidate["lineage"];
}
async function heuristicIssues(
  page: Page,
  config: EvolutionConfig,
): Promise<string[]> {
  return page.evaluate(({ minTargetSize, tabBudget }) => {
    const nodes = Array.from(
      document.querySelectorAll(
        "button,a[href],input:not([type=hidden]),select,textarea,[role=button],[tabindex]",
      ),
    );
    const issues: string[] = [];
    for (const el of nodes) {
      const key = el.id
        ? `#${el.id}`
        : `${el.tagName.toLowerCase()}:${Array.from(el.parentElement?.children ?? []).indexOf(el)}`;
      if ((el as HTMLInputElement).disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      let box = r;
      if (
        el instanceof HTMLInputElement &&
        ["checkbox", "radio"].includes(el.type)
      ) {
        const label = el.labels?.[0];
        if (label) box = label.getBoundingClientRect();
      }
      // Inline text links have a WCAG 2.5.8 exception; standalone controls do not.
      const inlineLink =
        el.tagName === "A" &&
        getComputedStyle(el).display === "inline" &&
        el.parentElement?.closest("p,li");
      if (
        !inlineLink &&
        (box.width < minTargetSize || box.height < minTargetSize)
      )
        issues.push(`target-size:${key}`);
      const tab = (el as HTMLElement).tabIndex;
      if (tab > 0) issues.push(`positive-tabindex:${key}`);
      if (el.getAttribute("role") === "button" && tab < 0)
        issues.push(`keyboard-unreachable:${key}`);
    }
    if (nodes.length > tabBudget)
      issues.push("keyboard-budget:too-many-controls");
    return issues;
  }, config.gate);
}
function axeKeys(axe: AxeSummary): string[] {
  return axe.violations.flatMap((v) =>
    v.targets.map((t) => `axe:${v.id}:${t.join("|")}`),
  );
}
export function addedGateIssues(
  base: GateMeasurement,
  after: GateMeasurement,
): string[] {
  const before = new Set([...axeKeys(base.axe), ...base.issues]);
  const added = [...axeKeys(after.axe), ...after.issues].filter(
    (key) => !before.has(key),
  );
  if (base.keyboardCompleted && !after.keyboardCompleted)
    added.push("keyboard-task:regressed");
  return added;
}
async function captureTask(
  page: Page,
  target: EvolutionTarget,
  path: string,
): Promise<void> {
  await page.screenshot({
    path: path.replace(/\.png$/, "-page.png"),
    fullPage: true,
  });
  const form = page
    .locator(target.task.submit)
    .locator("xpath=ancestor::form[1]");
  if (await form.count()) await form.first().screenshot({ path });
  else await page.screenshot({ path, fullPage: true });
}
async function measure(
  browser: Browser,
  target: EvolutionTarget,
  c: EvolutionConfig,
  spec: PatchSpec | null,
  screenshot?: string,
): Promise<GateMeasurement> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await installRuntime(page);
    // Gate always loads the original, never the current live experiment arm.
    const u = new URL(target.url);
    u.searchParams.set("lift_variant", "control");
    await page.goto(u.href, { waitUntil: "networkidle" });
    if (spec) {
      const apply = await applyOnSurface(page, spec);
      if (!apply.ok) {
        if (screenshot) {
          await openTask(page, target.task).catch(() => undefined);
          await captureTask(page, target, screenshot);
        }
        throw new Error(apply.error ?? "runtime rejected");
      }
    }
    const initial = await runAxe(page);
    const issues = [
      ...(await heuristicIssues(page, c)),
      ...(await contrastIssues(page, c.gate.contrastFloor)),
    ];
    await openTask(page, target.task);
    const taskAxe = await runAxe(page);
    issues.push(
      ...(await heuristicIssues(page, c)),
      ...(await contrastIssues(page, c.gate.contrastFloor)),
    );
    // Both navigation and the opened task must remain accessible.
    const violations = [...initial.violations, ...taskAxe.violations];
    const axe = {
      ...taskAxe,
      violations,
      ruleIds: [...new Set(violations.map((v) => v.id))],
      nodeCount: violations.reduce((s, v) => s + v.nodes, 0),
      violationCount: violations.length,
    };
    if (screenshot) await captureTask(page, target, screenshot);
    await page.goto(u.href, { waitUntil: "networkidle" });
    if (spec) {
      const result = await applyOnSurface(page, spec);
      if (!result.ok) throw new Error("runtime failed on keyboard task");
    }
    const attempt = await runTaskPersona(
      page,
      "keyboard",
      target.task,
      c,
    ).catch(() => ({ converted: false }));
    return {
      axe,
      issues: [...new Set(issues)],
      keyboardCompleted: attempt.converted,
    };
  } finally {
    await context.close();
  }
}
export async function gatePopulation(
  browser: Browser,
  target: EvolutionTarget,
  c: EvolutionConfig,
  candidates: EvolutionCandidate[],
  champion: PatchSpec | null,
  log: EventLog,
  screenshotDir?: string,
): Promise<EvolutionGateResult[]> {
  const baseline = await measure(
    browser,
    target,
    c,
    champion,
    screenshotDir ? `${screenshotDir}/control.png` : undefined,
  );
  const results: EvolutionGateResult[] = [];
  for (const candidate of candidates) {
    let measured = baseline;
    let error: string | undefined;
    try {
      measured = await measure(
        browser,
        target,
        c,
        candidate.spec,
        screenshotDir ? `${screenshotDir}/${candidate.spec.id}.png` : undefined,
      );
    } catch (err) {
      error = err instanceof Error ? err.message : "measurement failed";
    }
    const added = error ? [] : addedGateIssues(baseline, measured);
    const passed =
      !error && !added.length && candidate.lineage.source !== "gate-self-test";
    const reason = error
      ? `runtime/task backstop: ${error}`
      : added.length
        ? `added violations: ${added.join(", ")}`
        : candidate.lineage.source === "gate-self-test"
          ? "self-test never eligible"
          : "axe + keyboard + contrast + target-size: no added violations";
    const row: EvolutionGateResult = {
      specId: candidate.spec.id,
      title: candidate.title,
      kind: candidate.kind,
      spec: candidate.spec,
      apply: { ok: !error, error },
      baseline: baseline.axe,
      after: measured.axe,
      passed,
      reason,
      measurement: measured,
      baselineMeasurement: baseline,
      lineage: candidate.lineage,
    };
    results.push(row);
    log.emit(
      "gatekeeper",
      passed ? "pass" : "reject",
      `${row.specId}: ${reason}`,
      { generation: row.specId.split("-")[0], lineage: row.lineage },
    );
  }
  return results;
}
