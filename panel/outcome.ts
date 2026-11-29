import type { PanelRun, PersonaResult } from "./types.ts";
/** A budget-censored search cannot establish a barrier, even in a complete motor cohort. */
export function unmeasurable(r: PersonaResult): boolean {
  return (
    !!r.error ||
    (r.rates
      ? !r.rates.complete ||
        r.rates.samples.some(
          (s) => !s.completion && s.exploration?.status === "budget",
        )
      : !r.completion && r.exploration?.status === "budget")
  );
}
export function runSummary(run: Pick<PanelRun, "results">) {
  const measured = run.results.filter((r) => !unmeasurable(r));
  const completed = measured.filter((r) => r.completion).length;
  const failed = measured.length - completed;
  const unmeasured = run.results.length - measured.length;
  return {
    completed,
    failed,
    unmeasured,
    headline: `${run.results.length} of your customers tried to buy; ${failed} could not${unmeasured ? `; ${unmeasured} not yet measurable` : ""}`,
  };
}
export function ownerHeadline(run: Pick<PanelRun, "results">): string {
  const s = runSummary(run);
  return s.unmeasured
    ? `${run.results.length - s.unmeasured} of ${run.results.length} customer attempts measurable`
    : s.headline;
}
