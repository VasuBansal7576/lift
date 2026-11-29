import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { config as dotenv } from "dotenv";
import type { FixerConfig } from "./types.ts";
export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export function loadSecrets() {
  dotenv({ path: `${homedir()}/.config/lift/lift.env`, override: false });
}
export function loadConfig(path?: string): FixerConfig {
  const defaults = JSON.parse(
    readFileSync(new URL("./config.json", import.meta.url), "utf8"),
  );
  const custom = path ? JSON.parse(readFileSync(path, "utf8")) : {};
  const c = {
    ...defaults,
    ...custom,
    fingerprints: { ...defaults.fingerprints, ...custom.fingerprints },
    rules: { ...defaults.rules, ...custom.rules },
    gemini: { ...defaults.gemini, ...custom.gemini },
    vision: {
      ...defaults.vision,
      ...custom.vision,
      local: { ...defaults.vision.local, ...custom.vision?.local },
    },
    ocr: { ...defaults.ocr, ...custom.ocr },
    altQualityPolicy: {
      ...defaults.altQualityPolicy,
      ...custom.altQualityPolicy,
    },
    languageDetection: {
      ...defaults.languageDetection,
      ...custom.languageDetection,
    },
  } as FixerConfig;
  if (
    typeof c.fingerprints.enabled !== "boolean" ||
    typeof c.fingerprints.learn !== "boolean" ||
    typeof c.fingerprints.path !== "string" ||
    !c.fingerprints.path.trim()
  )
    throw new Error("Invalid fingerprint config");
  const bounds: Record<string, [number, number]> = {
    keyboardRepairLimit: [0, 10],
    baselineSamples: [2, 4],
    stabilityAttempts: [2, 5],
    navigationTimeoutMs: [1000, 60000],
    settleMs: [0, 10000],
    requestIntervalMs: [1000, 30000],
    maxElements: [10, 3000],
    maxPatches: [0, 50],
    hoverProbeLimit: [0, 12],
    keyboardSteps: [1, 100],
    stepMs: [0, 1000],
    targetSize: [24, 48],
    contrastRatio: [4.5, 7],
    focusMinContrast: [3, 7],
    visualDiffThreshold: [0, 1],
    maxVisualChange: [0, 1],
    newViolationPenalty: [1, 100],
    visualPenalty: [0, 100],
    taskWeight: [0, 50],
  };
  for (const [k, [lo, hi]] of Object.entries(bounds)) {
    const v = c[k as keyof FixerConfig];
    if (
      typeof v !== "number" ||
      !Number.isFinite(v) ||
      v < lo ||
      v > hi ||
      (["keyboardRepairLimit", "baselineSamples", "stabilityAttempts"].includes(
        k,
      ) &&
        !Number.isInteger(v))
    )
      throw new Error(`Invalid config ${k}: expected ${lo}..${hi}`);
  }
  for (const [k, v] of Object.entries(c.rules))
    if (typeof v !== "boolean") throw new Error(`Invalid rule toggle ${k}`);
  const providers = c.vision?.order;
  if (
    !providers ||
    providers.length !== 4 ||
    providers[3] !== "needs_description" ||
    new Set(providers).size !== 4 ||
    !["gemini", "local", "rules", "needs_description"].every((p) =>
      providers.includes(p as (typeof providers)[number]),
    ) ||
    !Number.isInteger(c.vision.maxImages) ||
    c.vision.maxImages < 0 ||
    c.vision.maxImages > 32 ||
    c.vision.maxAltChars < 20 ||
    c.vision.maxAltChars > 125 ||
    c.vision.minSpecificWords < 1 ||
    c.vision.minPixelRange < 1 ||
    c.vision.minPixelRange > 32 ||
    !Array.isArray(c.vision.local.stop) ||
    !c.vision.local.stop.every((s) => typeof s === "string" && s.length < 20) ||
    !Array.isArray(c.vision.genericWords) ||
    !Array.isArray(c.vision.nonDescriptiveWords) ||
    !c.vision.local ||
    c.vision.local.timeoutMs < 1000 ||
    c.vision.local.timeoutMs > 120000 ||
    !Number.isFinite(c.vision.local.maxSystemLoad) ||
    c.vision.local.maxSystemLoad < 1 ||
    c.vision.local.threads < 1 ||
    c.vision.local.threads > 2 ||
    c.vision.local.maxTokens < 10 ||
    c.vision.local.maxTokens > 150 ||
    !/^[a-zA-Z0-9._:-]+$/.test(c.vision.local.model) ||
    typeof c.vision.local.prompt !== "string"
  )
    throw new Error("Invalid vision provider config");
  if (
    !c.ocr ||
    typeof c.ocr.enabled !== "boolean" ||
    !Number.isInteger(c.ocr.maxImages) ||
    c.ocr.maxImages < 0 ||
    c.ocr.maxImages > 32 ||
    c.ocr.minConfidence < 80 ||
    c.ocr.minConfidence > 100 ||
    c.ocr.intervalMs < 500 ||
    c.ocr.maxWidth < 1 ||
    c.ocr.maxWidth > 400 ||
    c.ocr.maxHeight < 1 ||
    c.ocr.maxHeight > 120 ||
    c.ocr.maxWords < 1 ||
    c.ocr.maxWords > 20 ||
    c.ocr.timeoutMs < 100 ||
    c.ocr.timeoutMs > 5000 ||
    !c.altQualityPolicy ||
    !Number.isInteger(c.altQualityPolicy.minNouns) ||
    c.altQualityPolicy.minNouns < 1 ||
    ![
      c.altQualityPolicy.genericWords,
      c.altQualityPolicy.descriptiveNouns,
    ].every(
      (list) => Array.isArray(list) && list.every((w) => typeof w === "string"),
    ) ||
    !c.languageDetection ||
    !Number.isFinite(c.languageDetection.minMatches) ||
    c.languageDetection.minMatches < 3 ||
    !Number.isFinite(c.languageDetection.minMargin) ||
    c.languageDetection.minMargin < 1 ||
    !Object.entries(c.languageDetection.lexicons || {}).every(
      ([key, words]) =>
        /^[a-z]{2,3}$/.test(key) &&
        Array.isArray(words) &&
        words.every((w) => typeof w === "string"),
    ) ||
    typeof c.allowLocal !== "boolean" ||
    typeof c.gemini.enabled !== "boolean" ||
    !/^(?:gemini|gemma)-[a-z0-9.-]+$/.test(c.gemini.model) ||
    !Number.isInteger(c.gemini.maxCalls) ||
    c.gemini.maxCalls < 0 ||
    c.gemini.maxCalls > 10 ||
    !Number.isInteger(c.gemini.maxOutputTokens) ||
    c.gemini.maxOutputTokens < 256 ||
    c.gemini.maxOutputTokens > 8192 ||
    !Number.isInteger(c.gemini.imagesPerBatch) ||
    c.gemini.imagesPerBatch < 1 ||
    c.gemini.imagesPerBatch > 32 ||
    c.gemini.timeoutMs < 1000 ||
    c.gemini.timeoutMs > 60000 ||
    typeof c.gemini.prompt !== "string"
  )
    throw new Error("Invalid Gemini/local config");
  return c;
}
