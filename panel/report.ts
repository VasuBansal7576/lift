import { ownerHeadline, runSummary, unmeasurable } from "./outcome.ts";
import type { PanelReport, PersonaResult } from "./types.ts";
const h = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
function outcome(r: PersonaResult) {
  return unmeasurable(r)
    ? "not yet measurable"
    : r.completion
      ? "pass"
      : r.exploration?.status === "budget"
        ? "budget / unknown"
        : "no observed route";
}
function summaryScore(r: PersonaResult) {
  if (!r.rates) return `${outcome(r)} · ${(r.timeMs / 1000).toFixed(1)}s`;
  const q = r.rates,
    measured = q.samples.filter((s) => !s.error),
    mean =
      measured.reduce((n, s) => n + s.timeMs, 0) /
      Math.max(1, measured.length) /
      1000;
  return `${unmeasurable(r) ? "not yet measurable · " : ""}${q.completed}/${q.total} (${q.completionRate === null ? "unavailable" : (100 * q.completionRate).toFixed(0) + "%"}; 95% CI ${(q.ci95[0] * 100).toFixed(1)}–${(q.ci95[1] * 100).toFixed(1)}%) · mean ${mean.toFixed(1)}s${q.complete ? "" : " · incomplete"}`;
}
function attemptCell(r: PersonaResult) {
  return `<p><strong>${h(outcome(r))}</strong> · ${(r.timeMs / 1000).toFixed(1)}s · ${r.steps} actions · ${h(r.planner)} planner</p>${r.failureReason ? `<p>${h(r.failureReason)}</p>` : ""}${r.error ? `<p>Recording or measurement issue: ${h(r.error)}</p>` : ""}${r.fallbacks?.length ? `<p>${r.fallbacks.map(h).join("; ")}</p>` : ""}${r.videoPath ? `<video controls preload="metadata" aria-label="${h(r.persona)} ${h(r.variant)} attempt" src="${h(r.videoPath)}"></video>` : "<p>No representative video available.</p>"}`;
}
function cell(r: PersonaResult) {
  if (!r.rates) return attemptCell(r);
  const q = r.rates;
  return `<p><strong>${q.completed}/${q.total} simulated attempts completed (${q.completionRate === null ? "unavailable" : (q.completionRate * 100).toFixed(0) + "%"})</strong></p><p>95% Wilson sampling interval ${(q.ci95[0] * 100).toFixed(1)}–${(q.ci95[1] * 100).toFixed(1)}%. ${q.complete ? "All planned seeds measured." : `Incomplete: ${q.total}/${q.scheduled} measured; ${q.excluded} infrastructure exclusions.`} This interval describes the simulation, not human success rates.</p>${q.representativeFailure ? `<h4>Representative failure</h4>${attemptCell(q.representativeFailure)}` : ""}${q.representativeSuccess ? `<h4>Representative success</h4>${attemptCell(q.representativeSuccess)}` : ""}`;
}
export function panelSection(r: PanelReport): string {
  const beforeSummary = runSummary(r.before),
    afterSummary = r.after ? runSummary(r.after) : undefined;
  const uncertain = (before: PersonaResult) =>
    unmeasurable(before) ||
    !!r.after?.results.some(
      (x) => x.persona === before.persona && unmeasurable(x),
    );
  const details = (rows: PersonaResult[]) =>
    rows
      .map((before) => {
        const after = r.after?.results.find(
          (x) => x.persona === before.persona,
        );
        return `<details><summary>${h(before.persona)}: ${h(summaryScore(before))}${after ? ` → ${h(summaryScore(after))}` : ""}</summary><div class="pair"><div><h3>Before</h3>${cell(before)}</div>${after ? `<div><h3>After</h3>${cell(after)}</div>` : ""}</div></details>`;
      })
      .join("");
  return `<section aria-labelledby="persona-panel"><p class="badge">SIMULATED Persona Panel</p><h2 id="persona-panel">${h(beforeSummary.headline)}</h2><p>Task: ${h(r.task.description)}</p><p>Configured planner: ${h(r.config.provider)}/${h(r.config.model)}. Provider routes attempted: ${h(r.dataHandling?.providers.join(", ") || "deterministic heuristic")}. Planner provenance: ${h([...new Set([...r.before.results, ...(r.after?.results ?? [])].map((x) => x.planner))].join(", "))}.</p>${r.dataHandling?.remoteVisionUsed ? `<p><strong>page screenshots sent to Google Gemini API</strong></p>` : ""}<p>Five constrained agents approximate barriers. The headline describes one representative attempt per persona; stochastic rollouts and intervals are shown below. These are simulated attempts, not disabled user research, measured conversions, or a compliance score. A pass means only the stated URL, text, or accessibility condition was reached. Budget / unknown is not evidence that a route is inaccessible.</p>${afterSummary ? `<p><strong>After Lift: ${afterSummary.completed} completed; ${afterSummary.failed} could not; ${afterSummary.unmeasured} not yet measurable.</strong></p>` : ""}<h3>Measured task outcomes</h3>${details(r.before.results.filter((x) => !uncertain(x))) || "<p>No sufficiently measured attempts yet.</p>"}${r.before.results.some(uncertain) ? `<h3>Not yet measurable on this page</h3><p>These attempts exceeded a search budget, have incomplete sampling, or encountered an infrastructure problem. They are excluded from pass/fail counts. Rates below describe reaching the task within the simulation budget; censored searches do not establish an access barrier.</p>${details(r.before.results.filter(uncertain))}` : ""}</section>`;
}
export function renderPanelReport(r: PanelReport): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lift · SIMULATED Persona Panel</title><style>body{font:18px/1.55 system-ui;max-width:1100px;margin:auto;padding:24px;background:#f4f7f6;color:#172638}h1{font-size:clamp(30px,5vw,56px);line-height:1.1}.badge{font-weight:700;color:#225d48}details{background:white;border:1px solid #aabcb7;padding:16px;margin:12px 0;border-radius:12px}summary{cursor:pointer;font-weight:700}.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:20px}video{width:100%}button,a:focus-visible,summary:focus-visible{outline:3px solid #004ca3}</style><p class="badge">SIMULATED · constrained agents</p><h1>${h(ownerHeadline(r.before))}</h1>${panelSection(r)}</html>`;
}
