import type { PanelConfig, PersonaResult } from "../panel/types.ts";
import type { Counts } from "./types.ts";
import { digest } from "./admin.ts";
export interface Ledger {
  scope?: string;
  policy?: string;
  samples: Map<string, { seed: number; completion: boolean }>;
  legacy: boolean;
  legacyOutcome?: boolean;
  unknown: Set<string>;
}
export function ledger(): Ledger {
  return { samples: new Map(), legacy: false, unknown: new Set() };
}
export function wilson95(successes: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.959963984540054,
    p = successes / n,
    d = 1 + (z * z) / n,
    center = (p + (z * z) / (2 * n)) / d,
    half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}
function searchStatus(result: {
  completion: boolean;
  failureReason: string | null;
}) {
  return (result as typeof result & { exploration?: { status: string } })
    .exploration?.status;
}
export function unknownSearch(result: {
  completion: boolean;
  failureReason: string | null;
}): boolean {
  const status = searchStatus(result);
  if (result.completion || status === "unreachable") return false;
  return (
    status === "budget" ||
    (!status &&
      /budget|exhausted|untried|heuristic|token|timeout/i.test(
        result.failureReason ?? "",
      ))
  );
}
export function addMeasurement(
  count: Counts,
  result: PersonaResult,
  seen: Ledger,
  expectedScope: string,
  policy: PanelConfig,
) {
  const rates = result.rates;
  const {
    cacheDir: _,
    stochasticRollouts: __,
    stochasticTimeBudgetMs: ___,
    ...effectivePolicy
  } = policy;
  const policyId = digest(effectivePolicy);
  if (
    (seen.scope && seen.scope !== expectedScope) ||
    (seen.policy && seen.policy !== policyId)
  ) {
    count.errors++;
    count.incomplete = true;
    return;
  }
  seen.scope = expectedScope;
  seen.policy = policyId;
  if (!rates) {
    if (seen.samples.size) {
      count.errors++;
      count.incomplete = true;
      return;
    }
    seen.legacy = true;
    if (result.error || searchStatus(result) === "infrastructure") {
      count.errors++;
      return;
    }
    if (unknownSearch(result)) {
      count.unknown = (count.unknown ?? 0) + 1;
      count.incomplete = true;
      return;
    }
    if (seen.legacyOutcome !== undefined) {
      count.replaysExcluded = (count.replaysExcluded ?? 0) + 1;
      if (seen.legacyOutcome !== result.completion) {
        count.unknown = (count.unknown ?? 0) + 1;
        count.incomplete = true;
      }
      return;
    }
    seen.legacyOutcome = result.completion;
    count.n++;
    if (result.completion) count.successes++;
    return;
  }
  const samples = rates.samples ?? [],
    valid = samples.filter(
      (s) => !s.error && searchStatus(s) !== "infrastructure",
    );
  const known = valid.filter((s) => !unknownSearch(s));
  if (
    seen.legacy ||
    rates.method !== "wilson-95" ||
    rates.scope !== expectedScope ||
    samples.length > 10000 ||
    !Number.isSafeInteger(rates.scheduled) ||
    rates.scheduled < 1 ||
    (rates.total !== valid.length && rates.total !== known.length) ||
    rates.completed !== valid.filter((s) => s.completion).length ||
    rates.completionRate !==
      (rates.total ? rates.completed / rates.total : null) ||
    valid.some(
      (s) =>
        !s.sampleId ||
        !Number.isSafeInteger(s.seed) ||
        typeof s.completion !== "boolean",
    ) ||
    new Set(valid.map((s) => s.sampleId)).size !== valid.length
  ) {
    count.errors++;
    count.incomplete = true;
    return;
  }
  if (
    (seen.scope && seen.scope !== rates.scope) ||
    (seen.policy && seen.policy !== policyId)
  ) {
    count.errors++;
    count.incomplete = true;
    return;
  }
  seen.scope = rates.scope;
  seen.policy = policyId;
  const summary = count.sampling ?? {
    method: "wilson-95" as const,
    scope: rates.scope,
    policy: policyId,
    ci95: [0, 1] as [number, number],
    duplicatesExcluded: 0,
    excludedInfrastructure: 0,
    complete: true,
    seeds: [],
  };
  for (const sample of valid.filter(unknownSearch)) {
    if (!seen.unknown.has(sample.sampleId)) {
      seen.unknown.add(sample.sampleId);
      count.unknown = (count.unknown ?? 0) + 1;
    }
    count.incomplete = true;
  }
  for (const sample of known) {
    const old = seen.samples.get(sample.sampleId);
    if (old) {
      summary.duplicatesExcluded++;
      if (old.seed !== sample.seed || old.completion !== sample.completion) {
        count.errors++;
        count.incomplete = true;
      }
      continue;
    }
    seen.samples.set(sample.sampleId, {
      seed: sample.seed,
      completion: sample.completion,
    });
    count.n++;
    if (sample.completion) count.successes++;
  }
  const errors = samples.length - valid.length;
  count.errors += errors;
  summary.excludedInfrastructure += errors;
  summary.complete =
    summary.complete &&
    rates.complete &&
    rates.total === rates.scheduled &&
    known.length === valid.length;
  if (!summary.complete) count.incomplete = true;
  summary.seeds = [...seen.samples.values()].map((s) => s.seed);
  summary.ci95 = wilson95(count.successes, count.n);
  count.sampling = summary;
}
