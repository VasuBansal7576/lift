import { mulberry32 } from "../shared/rng.ts";
import type { Counts, GuardrailConfig, Scorecard, Variant } from "./types.ts";
import { readFileSync } from "node:fs";
const defaults: GuardrailConfig = JSON.parse(
  readFileSync(new URL("./config.json", import.meta.url), "utf8"),
);
export function config(input: Partial<GuardrailConfig> = {}): GuardrailConfig {
  const c = { ...defaults, ...input };
  for (const k of [
    "completionThreshold",
    "maxDrop",
    "winnerProbability",
    "credibleMass",
  ] as const)
    if (!Number.isFinite(c[k]) || c[k] < 0 || c[k] > 1)
      throw new Error(`Invalid ${k}`);
  if (c.credibleMass <= 0 || c.credibleMass >= 1 || c.winnerProbability <= 0.5)
    throw new Error("Invalid probability thresholds");
  for (const k of [
    "minBreachSamples",
    "minWinnerSamples",
    "draws",
    "trials",
  ] as const)
    if (!Number.isInteger(c[k]) || c[k] < 1) throw new Error(`Invalid ${k}`);
  if (
    c.draws < 1000 ||
    c.draws > 100000 ||
    c.trials > 100 ||
    !Number.isFinite(c.seed) ||
    !Number.isFinite(c.maxStepPoints) ||
    c.maxStepPoints <= 0 ||
    c.maxStepPoints > 100
  )
    throw new Error("Invalid simulation bounds");
  return c;
}
function normal(r: () => number) {
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}
function gamma(a: number, r: () => number): number {
  if (a < 1) return gamma(a + 1, r) * Math.pow(r(), 1 / a);
  const d = a - 1 / 3,
    c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(r),
      v = (1 + c * x) ** 3;
    if (v <= 0) continue;
    const u = r();
    if (
      u < 1 - 0.0331 * x ** 4 ||
      Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))
    )
      return d * v;
  }
}
function beta(s: number, n: number, r: () => number) {
  const x = gamma(1 + s, r),
    y = gamma(1 + n - s, r);
  return x / (x + y);
}
function groupedScore(
  need: Scorecard["need"],
  groups: Record<string, Counts[]>,
  c: GuardrailConfig,
): Scorecard {
  const keys = Object.keys(groups);
  if (!keys.length) throw new Error("No variants");
  for (const group of Object.values(groups))
    for (const x of group)
      if (
        !Number.isInteger(x.n) ||
        !Number.isInteger(x.successes) ||
        x.n < 0 ||
        x.successes < 0 ||
        x.successes > x.n
      )
        throw new Error("Invalid counts");
  const r = mulberry32(c.seed),
    samples: Record<string, number[]> = {},
    wins: Record<string, number> = {};
  keys.forEach((k) => {
    samples[k] = [];
    wins[k] = 0;
  });
  for (let i = 0; i < c.draws; i++) {
    let best = keys[0],
      max = -1;
    for (const k of keys) {
      const g = groups[k],
        v = g.reduce((n, x) => n + beta(x.successes, x.n, r), 0) / g.length;
      samples[k].push(v);
      if (v > max) {
        max = v;
        best = k;
      }
    }
    wins[best]++;
  }
  const tail = (1 - c.credibleMass) / 2;
  const variants = Object.fromEntries(
    keys.map((k) => {
      const group = groups[k],
        x: Counts =
          group.length === 1
            ? group[0]
            : {
                successes: group.reduce((n, x) => n + x.successes, 0),
                n: group.reduce((n, x) => n + x.n, 0),
                errors: group.reduce((n, x) => n + x.errors, 0),
                unknown: group.reduce((n, x) => n + (x.unknown ?? 0), 0),
                replaysExcluded: group.reduce(
                  (n, x) => n + (x.replaysExcluded ?? 0),
                  0,
                ),
                incomplete: group.some((x) => x.incomplete),
              },
        a = samples[k].sort((a, b) => a - b);
      return [
        k,
        {
          ...x,
          rate: group.every((x) => x.n)
            ? group.reduce((n, x) => n + x.successes / x.n, 0) / group.length
            : null,
          mean:
            group.reduce((n, x) => n + (1 + x.successes) / (2 + x.n), 0) /
            group.length,
          ci: [
            a[Math.floor(tail * (c.draws - 1))],
            a[Math.ceil((1 - tail) * (c.draws - 1))],
          ] as [number, number],
          probabilityBest: wins[k] / c.draws,
        },
      ];
    }),
  );
  const best = keys.reduce((a, b) => (wins[b] > wins[a] ? b : a)),
    enough =
      keys.length > 1 &&
      keys.every((k) =>
        groups[k].every(
          (x) => x.n >= c.minWinnerSamples && x.errors === 0 && !x.incomplete,
        ),
      ) &&
      variants[best].probabilityBest >= c.winnerProbability;
  return {
    need,
    variants,
    decision: {
      status: enough ? "winner" : "not_enough_data",
      variant: enough ? best : null,
      reason: enough
        ? "Highest posterior probability within this SIMULATED panel"
        : "Not enough data or posterior separation in one or more needs; keep collecting independent observations",
    },
  };
}
export function score(
  need: Scorecard["need"],
  counts: Record<string, Counts>,
  c: GuardrailConfig,
): Scorecard {
  return groupedScore(
    need,
    Object.fromEntries(Object.entries(counts).map(([k, x]) => [k, [x]])),
    c,
  );
}
/** Equal-need posterior mixture: motor rollouts do not silently outweigh deterministic personas. */
export function overallScore(
  cards: Scorecard[],
  c: GuardrailConfig,
): Scorecard {
  if (!cards.length) throw new Error("No need cards");
  const keys = Object.keys(cards[0].variants);
  return groupedScore(
    "overall",
    Object.fromEntries(
      keys.map((k) => [k, cards.map((card) => card.variants[k])]),
    ),
    c,
  );
}
/** Posterior Thompson draws estimate desired shares. Convex movement preserves 100 and bounds every step. */
export function thompsonWeights(
  variants: Variant[],
  card: Scorecard,
  maxStep: number,
): Record<string, number> {
  if (!Number.isFinite(maxStep) || maxStep <= 0 || maxStep > 100)
    throw new Error("Invalid step");
  if (card.decision.status !== "winner")
    throw new Error("Not enough data for reweighting");
  const target = variants.map(
    (v) => 100 * card.variants[v.key].probabilityBest,
  );
  const distance = Math.max(
    ...variants.map((v, i) => Math.abs(target[i] - v.weight)),
  );
  const factor = distance ? Math.min(1, maxStep / distance) : 0;
  const weights = variants.map(
    (v, i) => v.weight + factor * (target[i] - v.weight),
  );
  return Object.fromEntries(variants.map((v, i) => [v.key, weights[i]]));
}
