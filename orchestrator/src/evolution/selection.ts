import type { PatchSpec } from "../../../shared/patch-spec.ts";
import type { ArmChance, AnalystRecommendation } from "../types.ts";
import type { FlagsmithResultsLike } from "../agents/analyst.ts";
import { parseArmChances, recommendWinner } from "../agents/analyst.ts";
import type { EvolutionConfig } from "./config.ts";

export function sampleFloorMet(
  envelope: FlagsmithResultsLike | null,
  c: EvolutionConfig,
  expected: string[],
): boolean {
  const variants = envelope?.results?.payload?.metrics?.[0]?.variants ?? {};
  const inference = envelope?.results?.payload?.metrics?.[0]?.inference ?? {};
  return (
    expected.length > 1 &&
    expected.every(
      (k) =>
        Number(variants[k]?.n ?? 0) >= c.minIdentitiesPerArm &&
        Number(variants[k]?.sum ?? 0) >= c.minConversionsPerArm &&
        (k === "control" || Number.isFinite(inference[k]?.chance_to_win)),
    )
  );
}
export function selectGeneration(
  envelope: FlagsmithResultsLike | null,
  c: EvolutionConfig,
  specs: PatchSpec[],
  control: PatchSpec | null,
): {
  recommendation: AnalystRecommendation;
  parents: PatchSpec[];
  champion: PatchSpec | null;
  killed: string[];
  unselected: string[];
  improvement: number | null;
  arms: ArmChance[];
} {
  const expected = ["control", ...specs.map((s) => s.id)];
  const ready = sampleFloorMet(envelope, c, expected);
  const arms = ready
    ? parseArmChances(envelope).filter((a) => expected.includes(a.key))
    : [];
  let recommendation = recommendWinner(arms, c.threshold);
  if (!ready && recommendation.kind === "keep_collecting")
    recommendation.reason =
      "Pre-registered per-arm sample/conversion/inference floor not met; keep collecting.";
  const byKey = new Map(specs.map((s) => [s.id, s]));
  byKey.set(
    "control",
    control ?? { id: "original-control", version: 0, ops: [] },
  );
  const killed = arms
    .filter(
      (a) =>
        a.key !== "control" &&
        a.ciHigh != null &&
        a.ciHigh < 0 &&
        a.n! >= c.minIdentitiesPerArm,
    )
    .map((a) => a.key);
  const parents = arms
    .filter((a) => !killed.includes(a.key))
    .slice(0, 2)
    .flatMap((a) => (byKey.has(a.key) ? [byKey.get(a.key)!] : []));
  // Flagsmith omits baseline inference; a measured baseline can still be the protected second parent.
  if (parents.length === 1) {
    const baseline = byKey.get("control")!;
    if (parents[0].id !== baseline.id) parents.push(baseline);
  }
  let champion = control;
  let improvement: number | null = null;
  if (recommendation.kind === "winner" && recommendation.arm !== "control") {
    const winnerKey = recommendation.arm;
    const winning = arms.find((a) => a.key === winnerKey)!;
    // CI is reported by Flagsmith; absent CI is not invented or treated as proof.
    if (
      winning.ciLow != null &&
      winning.ciLow > 0 &&
      winning.lift != null &&
      winning.lift >= c.minLift
    ) {
      champion = byKey.get(recommendation.arm) ?? control;
      improvement = winning.lift;
    } else {
      recommendation = {
        kind: "keep_collecting",
        leading: winning.key,
        chanceToWin: winning.chanceToWin,
        threshold: c.threshold,
        arms,
        source: "flagsmith",
        reason:
          "Chance threshold reached but positive CI/minLift not established; champion stays.",
      };
    }
  }
  const selected = new Set(parents.map((p) => p.id));
  const unselected = specs
    .filter((s) => !selected.has(s.id) && !killed.includes(s.id))
    .map((s) => s.id);
  return {
    recommendation,
    parents,
    champion,
    killed,
    unselected,
    improvement,
    arms,
  };
}
