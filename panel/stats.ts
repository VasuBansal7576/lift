/** Wilson score interval; sampling uncertainty over simulated rollouts, not human outcomes. */
export function wilson95(completed: number, total: number): [number, number] {
  if (
    !Number.isInteger(total) ||
    !Number.isInteger(completed) ||
    total < 0 ||
    completed < 0 ||
    completed > total
  )
    throw new Error("Invalid binomial counts");
  if (!total) return [0, 1];
  const z = 1.959963984540054,
    p = completed / total,
    d = 1 + (z * z) / total,
    center = (p + (z * z) / (2 * total)) / d,
    half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / d;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

import { createHash } from "node:crypto";
import type { PanelConfig, PanelTask } from "./types.ts";
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, v]) => [key, canonical(v)]),
    );
  return value;
}
export function sampleIdentity(
  scope: string,
  task: PanelTask,
  config: PanelConfig,
  seed: number,
): string {
  const {
    cacheDir: _cache,
    stochasticRollouts: _n,
    stochasticTimeBudgetMs: _aggregate,
    ...policy
  } = config;
  return createHash("sha256")
    .update(
      JSON.stringify(canonical({ v: 1, scope, task, config: policy, seed })),
    )
    .digest("hex");
}
