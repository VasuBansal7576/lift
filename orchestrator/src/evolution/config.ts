import { homedir } from "node:os";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

export const EVOLUTION_PERSONAS = [
  "mouse",
  "keyboard",
  "screen-reader",
  "low-vision",
  "motor",
  "cognitive-load",
] as const;
export type EvolutionPersona = (typeof EVOLUTION_PERSONAS)[number];
export interface TaskContract {
  entry: string[];
  fields: Array<{ selector: string; value: string; check?: boolean }>;
  submit: string;
  success: string;
}
export interface EvolutionTarget {
  url: string;
  task: TaskContract;
}
export interface EvolutionConfig {
  panelFitness: import("../../../panel/fitness.ts").PanelFitnessConfig;
  prompt: string;
  population: number;
  generations: number;
  minGenerations: number;
  patience: number;
  minLift: number;
  mutationRate: number;
  crossoverRate: number;
  seed: number;
  rngMode: "seed-generation-v1" | "run-id-v0";
  trafficN: number;
  concurrency: number;
  keepRate: number;
  threshold: number;
  resultsWaitMs: number;
  minIdentitiesPerArm: number;
  minConversionsPerArm: number;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  thinkingBudget: number;
  maxLlmCalls: number;
  maxRepairAttempts: number;
  llmBatchSize: number;
  cacheDir: string;
  templateFallback: boolean;
  apply: boolean;
  allowRemote: boolean;
  uiPort: number;
  personaMix: Record<EvolutionPersona, number>;
  gate: {
    minTargetSize: number;
    contrastFloor: number;
    tabBudget: number;
    motorJitter: number;
    maxFields: number;
    maxWords: number;
  };
}
export const DEFAULT_EVOLUTION_CONFIG: EvolutionConfig = {
  panelFitness: { enabled: false, task: null },
  prompt:
    "Design a checkout that maximises completed orders, for keyboard and screen-reader users too",
  population: 10,
  generations: 5,
  minGenerations: 3,
  patience: 2,
  minLift: 0.01,
  mutationRate: 0.35,
  crossoverRate: 0.7,
  seed: 20261128,
  rngMode: "seed-generation-v1",
  trafficN: 1600,
  concurrency: 1,
  keepRate: 0.9,
  threshold: 0.95,
  resultsWaitMs: 420000,
  minIdentitiesPerArm: 50,
  minConversionsPerArm: 5,
  model: "gemini-3.1-flash-lite",
  temperature: 0.7,
  maxOutputTokens: 24000,
  thinkingBudget: 0,
  maxLlmCalls: 25,
  maxRepairAttempts: 1,
  llmBatchSize: 2,
  cacheDir: resolve(homedir(), "Desktop/lift-ops/llm-cache/s3"),
  templateFallback: true,
  apply: false,
  allowRemote: false,
  uiPort: 4161,
  personaMix: {
    mouse: 0.4,
    keyboard: 0.15,
    "screen-reader": 0.15,
    "low-vision": 0.1,
    motor: 0.1,
    "cognitive-load": 0.1,
  },
  gate: {
    minTargetSize: 24,
    contrastFloor: 4.5,
    tabBudget: 100,
    motorJitter: 10,
    maxFields: 12,
    maxWords: 1000,
  },
};
export function parseEvolutionConfig(raw: unknown): EvolutionConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Config must be an object");
  const r = raw as Partial<EvolutionConfig>;
  const c = {
    ...DEFAULT_EVOLUTION_CONFIG,
    ...r,
    personaMix: { ...DEFAULT_EVOLUTION_CONFIG.personaMix, ...r.personaMix },
    gate: { ...DEFAULT_EVOLUTION_CONFIG.gate, ...r.gate },
  };
  if (typeof c.panelFitness?.enabled !== "boolean" || (c.panelFitness.enabled && !c.panelFitness.task)) throw new Error("panelFitness needs enabled boolean and a task when enabled");
  for (const key of Object.keys(r))
    if (!(key in DEFAULT_EVOLUTION_CONFIG))
      throw new Error(`Unknown evolution setting: ${key}`);
  for (const key of [
    "population",
    "generations",
    "minGenerations",
    "patience",
    "trafficN",
    "concurrency",
    "minIdentitiesPerArm",
    "minConversionsPerArm",
    "maxLlmCalls",
    "llmBatchSize",
    "maxOutputTokens",
    "uiPort",
  ] as const) {
    if (!Number.isInteger(c[key]) || c[key] < 1)
      throw new Error(`${key} must be a positive integer`);
  }
  if (c.population > 20 || c.generations > 50 || c.concurrency > 2)
    throw new Error(
      "Bounded budgets: population <=20, generations <=50, concurrency <=2",
    );
  if (c.minGenerations > c.generations)
    throw new Error("minGenerations must be <= generations");
  for (const key of [
    "mutationRate",
    "crossoverRate",
    "keepRate",
    "minLift",
  ] as const)
    if (!Number.isFinite(c[key]) || c[key] < 0 || c[key] > 1)
      throw new Error(`${key} must be in [0,1]`);
  if (!Number.isFinite(c.threshold) || c.threshold < 0.95 || c.threshold > 1)
    throw new Error("threshold must be in [0.95,1]");
  if (
    !Number.isFinite(c.resultsWaitMs) ||
    c.resultsWaitMs < 0 ||
    c.resultsWaitMs > 900000
  )
    throw new Error("resultsWaitMs must be in [0,900000]");
  if (!Number.isInteger(c.seed) || c.seed < 0)
    throw new Error("seed must be a nonnegative integer");
  if (!Number.isFinite(c.temperature) || c.temperature < 0 || c.temperature > 2)
    throw new Error("temperature must be in [0,2]");
  if (
    !Number.isInteger(c.thinkingBudget) ||
    c.thinkingBudget < 0 ||
    c.thinkingBudget > 8192
  )
    throw new Error("thinkingBudget must be in [0,8192]");
  if (
    typeof c.prompt !== "string" ||
    !c.prompt.trim() ||
    c.prompt.length > 4000 ||
    !/^[a-zA-Z0-9._-]+$/.test(c.model)
  )
    throw new Error("Invalid prompt/model");
  for (const key of ["templateFallback", "apply", "allowRemote"] as const)
    if (typeof c[key] !== "boolean") throw new Error(`${key} must be boolean`);
  for (const [key, value] of Object.entries(c.gate))
    if (
      !(key in DEFAULT_EVOLUTION_CONFIG.gate) ||
      !Number.isFinite(value) ||
      value <= 0
    )
      throw new Error(`Invalid gate setting ${key}`);
  if (
    c.gate.minTargetSize < 24 ||
    c.gate.contrastFloor < 4.5 ||
    c.minIdentitiesPerArm < 50 ||
    c.minConversionsPerArm < 5
  )
    throw new Error("Accessibility and inference floors cannot be lowered");
  for (const key of Object.keys(c.personaMix))
    if (!EVOLUTION_PERSONAS.includes(key as EvolutionPersona))
      throw new Error(`Unknown persona ${key}`);
  const weights = Object.values(c.personaMix);
  if (
    weights.some((n) => !Number.isFinite(n) || n < 0) ||
    Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-8
  )
    throw new Error("personaMix must sum to 1");
  if (!["seed-generation-v1", "run-id-v0"].includes(c.rngMode))
    throw new Error("Invalid rngMode");
  if (typeof c.cacheDir !== "string" || !c.cacheDir.trim())
    throw new Error("cacheDir must be a path");
  if (c.cacheDir.startsWith("~/"))
    c.cacheDir = resolve(homedir(), c.cacheDir.slice(2));
  return c;
}
export function loadEvolutionConfig(path: string): EvolutionConfig {
  return parseEvolutionConfig(JSON.parse(readFileSync(path, "utf8")));
}
export function loadTargets(path: string): EvolutionTarget[] {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(raw) || !raw.length)
    throw new Error("targets must be a nonempty JSON array");
  for (const target of raw) {
    const u = new URL(target.url);
    if (!["http:", "https:"].includes(u.protocol))
      throw new Error("target must be http(s)");
    const t = target.task;
    if (
      !t ||
      !Array.isArray(t.entry) ||
      !t.entry.every((s: unknown) => typeof s === "string") ||
      !Array.isArray(t.fields) ||
      typeof t.submit !== "string" ||
      typeof t.success !== "string"
    )
      throw new Error("Every target needs a task contract");
    if (
      t.fields.some(
        (f: { selector?: unknown; value?: unknown }) =>
          typeof f.selector !== "string" || typeof f.value !== "string",
      )
    )
      throw new Error("Task fields require selector/value");
  }
  return raw;
}
