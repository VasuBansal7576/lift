import { unmeasurable } from "./outcome.ts";
import { runPanel } from "./index.ts";
import { installRuntime, applyRuntime } from "../fixer/runtime.ts";
import type { PanelConfig, PanelTask } from "./types.ts";
import type { PatchSpec } from "../shared/patch-spec.ts";
export interface PanelFitnessConfig {
  enabled: boolean;
  task: PanelTask | null;
  config?: Partial<PanelConfig>;
}
export interface PanelFitnessResult {
  label: "SIMULATED";
  specId: string;
  score: number;
  perPersona: Record<string, number>;
  reportPath: string;
}
export class PanelFitnessUnavailableError extends Error {}
/** Call only on axe-gated specs. No Flagsmith writes or real conversion events. */
export async function measurePanelFitness(input: {
  url: string;
  task: PanelTask;
  spec: PatchSpec;
  seed: number;
  outputDir: string;
  config?: Partial<PanelConfig>;
}): Promise<PanelFitnessResult> {
  const report = await runPanel({
    pageFactory: async (context) => {
      await installRuntime(context);
      const page = await context.newPage();
      await page.goto(input.url, { waitUntil: "domcontentloaded" });
      return page;
    },
    variant: {
      id: input.spec.id,
      apply: async (page) => {
        const applied = await applyRuntime(page, input.spec);
        if (!applied.ok)
          throw new Error("Gated fitness patch no longer applies");
      },
    },
    task: input.task,
    seed: input.seed,
    config: input.config,
    outputDir: input.outputDir,
  });
  const measured = report.after!;
  if (measured.results.some(unmeasurable))
    throw new PanelFitnessUnavailableError(
      "SIMULATED panel fitness unavailable: incomplete measurement or search budget unknown; no barrier score inferred",
    );
  return {
    label: "SIMULATED",
    specId: input.spec.id,
    score:
      measured.results.reduce(
        (n, r) => n + (r.rates?.completionRate ?? Number(r.completion)),
        0,
      ) / measured.results.length,
    perPersona: Object.fromEntries(
      measured.results.map((r) => [
        r.persona,
        r.rates?.completionRate ?? Number(r.completion),
      ]),
    ),
    reportPath: report.jsonPath,
  };
}
/** Optional parental fitness only. It never changes an inference result, champion, or rollout. */
export function panelParents<T extends { id: string }>(
  statistical: T[],
  candidates: T[],
  fitness: PanelFitnessResult[],
  count = 2,
): T[] {
  const scores = new Map(fitness.map((r) => [r.specId, r.score]));
  return [
    ...new Map([...statistical, ...candidates].map((s) => [s.id, s])).values(),
  ]
    .sort((a, b) => (scores.get(b.id) ?? -1) - (scores.get(a.id) ?? -1))
    .slice(0, count);
}

/** Unknown measurements must not penalize one candidate relative to another. */
export function completePanelFitness(
  candidates: { id: string }[],
  fitness: PanelFitnessResult[],
): boolean {
  return (
    candidates.length > 0 &&
    candidates.every((c) => fitness.some((f) => f.specId === c.id))
  );
}
