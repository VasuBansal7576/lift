import { readFileSync } from "node:fs";
import type { PanelConfig } from "./types.ts";
export const DEFAULT_CONFIG = JSON.parse(
  readFileSync(new URL("./config.json", import.meta.url), "utf8"),
) as PanelConfig;
export function panelConfig(input: Partial<PanelConfig> = {}): PanelConfig {
  for (const key of Object.keys(input))
    if (!(key in DEFAULT_CONFIG))
      throw new Error(`Unknown panel tunable: ${key}`);
  const c = {
    ...DEFAULT_CONFIG,
    ...input,
    cognitive: {
      ...DEFAULT_CONFIG.cognitive,
      maxSteps: Math.min(
        DEFAULT_CONFIG.cognitive.maxSteps,
        input.maxSteps ?? DEFAULT_CONFIG.maxSteps,
      ),
      maxTimeMs: Math.min(
        DEFAULT_CONFIG.cognitive.maxTimeMs,
        input.maxTimeMs ?? DEFAULT_CONFIG.maxTimeMs,
      ),
      maxTokens: Math.min(
        DEFAULT_CONFIG.cognitive.maxTokens,
        input.maxTokens ?? DEFAULT_CONFIG.maxTokens,
      ),
      ...input.cognitive,
    },
  };
  if (!["ollama", "gemini", "heuristic"].includes(c.provider))
    throw new Error("Unknown panel provider");
  if (!c.model || !c.cacheDir || !/^https?:\/\//.test(c.endpoint))
    throw new Error("Invalid panel model/cache/endpoint");
  for (const [key, v] of Object.entries({
    jitterRadius: c.jitterRadius,
    zoom: c.zoom,
    blurPx: c.blurPx,
    maxSteps: c.maxSteps,
    maxTimeMs: c.maxTimeMs,
    maxTokens: c.maxTokens,
    ...Object.fromEntries(
      Object.entries(c.cognitive).map(([k, v]) => [`cognitive.${k}`, v]),
    ),
  })) {
    if (!Number.isFinite(v) || v < 0 || v > 1e7)
      throw new Error(`Invalid panel tunable: ${key}`);
  }
  if (
    !Number.isInteger(c.maxSteps) ||
    !Number.isInteger(c.maxTokens) ||
    !Number.isInteger(c.cognitive.maxSteps) ||
    !Number.isInteger(c.cognitive.maxTokens)
  )
    throw new Error("Step and token budgets must be integers");
  if (
    c.jitterRadius < 1 ||
    c.jitterRadius > 200 ||
    c.zoom > 8 ||
    c.blurPx > 8 ||
    c.maxSteps > 100 ||
    c.maxTimeMs > 300000 ||
    c.maxTokens > 200000 ||
    c.cognitive.maxSteps > c.maxSteps ||
    c.cognitive.maxTimeMs > c.maxTimeMs ||
    c.cognitive.maxTokens > c.maxTokens
  )
    throw new Error("Persona tunables exceed bounded simulation limits");
  if (
    c.zoom < 4 ||
    c.maxSteps < 1 ||
    c.maxTimeMs < 1 ||
    c.maxTokens < 1 ||
    c.cognitive.maxSteps < 1 ||
    c.cognitive.maxTimeMs < 1 ||
    c.cognitive.maxTokens < 1
  )
    throw new Error(
      "Persona zoom must be at least 400%; budgets must be positive",
    );
  if (
    !Number.isInteger(c.stochasticRollouts ?? 20) ||
    (c.stochasticRollouts ?? 20) < 1 ||
    (c.stochasticRollouts ?? 20) > 100
  )
    throw new Error("stochasticRollouts must be 1..100");
  if (
    !Number.isFinite(c.stochasticTimeBudgetMs ?? 180000) ||
    (c.stochasticTimeBudgetMs ?? 180000) < 1000 ||
    (c.stochasticTimeBudgetMs ?? 180000) > 600000
  )
    throw new Error("stochasticTimeBudgetMs must be 1000..600000");
  if (
    !Number.isFinite(c.lowVisionMinContrast ?? 4.5) ||
    (c.lowVisionMinContrast ?? 4.5) < 3 ||
    (c.lowVisionMinContrast ?? 4.5) > 10
  )
    throw new Error("lowVisionMinContrast must be 3..10");
  for (const [key, value] of [
    ["maxStates", c.maxStates ?? 40],
    ["maxCandidatesPerState", c.maxCandidatesPerState ?? 12],
  ] as const)
    if (!Number.isInteger(value) || value < 1 || value > 200)
      throw new Error(`${key} must be1..200`);
  if (
    !Number.isFinite(c.plannerTimeoutMs ?? 8000) ||
    (c.plannerTimeoutMs ?? 8000) < 500 ||
    (c.plannerTimeoutMs ?? 8000) > 30000
  )
    throw new Error("plannerTimeoutMs must be500..30000");
  if (
    typeof c.allowRemoteVision !== "boolean" ||
    !Array.isArray(c.remoteDemoUrls) ||
    !c.remoteDemoUrls.every(
      (v) =>
        typeof v === "string" &&
        /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//.test(v),
    )
  )
    throw new Error(
      "Remote vision requires explicit consent boolean and loopback demo URL list",
    );
  return c;
}
export function random(seed: number): () => number {
  let n = seed >>> 0;
  return () => {
    n += 0x6d2b79f5;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function jitter(rng: () => number, radius: number) {
  const angle = rng() * 2 * Math.PI,
    r = Math.sqrt(rng()) * radius;
  return { dx: Math.cos(angle) * r, dy: Math.sin(angle) * r };
}
