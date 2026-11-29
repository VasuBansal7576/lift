import type { BrowserContext, Page } from "@playwright/test";

export const PERSONAS = [
  "blind",
  "keyboard",
  "tremor",
  "low-vision",
  "cognitive",
] as const;
export type PersonaId = (typeof PERSONAS)[number];
export type SuccessPredicate =
  | { kind: "url"; includes: string }
  | { kind: "text"; includes: string }
  | { kind: "accessibility"; role?: string; name: string };
export interface PanelTask {
  description: string;
  success: SuccessPredicate;
  /** Defaults to false: blocks non-GET network requests and form submissions. */
  allowMutations?: boolean;
}
/** Factory must create a fresh page in the supplied recording context. Runner owns cleanup. */
export type PageFactory = (
  context: BrowserContext,
  persona: PersonaId,
) => Promise<Page>;
export interface PanelInjection {
  id: string;
  /** Runs after navigation, on every document, before the first observation. */
  apply: (page: Page, persona: PersonaId) => Promise<void>;
}
export interface PanelConfig {
  model: string;
  provider: "ollama" | "gemini" | "heuristic";
  endpoint: string;
  cacheDir: string;
  jitterRadius: number;
  zoom: number;
  blurPx: number;
  lowVisionMinContrast?: number;
  /** Explicit opt-in. Remote planning is limited to public pages and listed loopback demos. */
  allowRemoteVision?: boolean;
  remoteDemoUrls?: string[];
  plannerTimeoutMs?: number;
  maxStates?: number;
  maxCandidatesPerState?: number;
  stochasticRollouts?: number;
  stochasticTimeBudgetMs?: number;
  maxSteps: number;
  maxTimeMs: number;
  maxTokens: number;
  cognitive: {
    maxSteps: number;
    maxTimeMs: number;
    maxTokens: number;
    distractionCost: number;
  };
}
export interface RunPanelInput {
  url?: string;
  pageFactory?: PageFactory;
  task: PanelTask;
  seed?: number;
  /** Stable target+variant+revision identity for seed deduplication across repeated Guardrail calls. */
  sampleScope?: string;
  /** Baseline always runs; variant runs in fresh contexts with matching persona seeds. */
  variant?: PanelInjection;
  outputDir?: string;
  /** Headless calibration can disable recording; normal runs record attempts. */
  recordVideo?: boolean;
  config?: Partial<PanelConfig>;
  personas?: PersonaId[];
}
export interface PersonaResult {
  persona: PersonaId;
  variant: string;
  completion: boolean;
  steps: number;
  timeMs: number;
  failureReason: string | null;
  tracePath: string;
  videoPath: string | null;
  screenshotPath: string | null;
  planner: "llm" | "heuristic" | "mixed";
  error?: string;
  entryUrl?: string;
  remoteVisionUsed?: boolean;
  providersUsed?: string[];
  fallbacks?: string[];
  exploration?: {
    status: "success" | "unreachable" | "budget" | "infrastructure";
    states: number;
    unexplored: number;
    backtracks: number;
  };
  /** Legacy completion is this representative attempt; consumers should use rates when present. */
  rates?: PanelRates;
}
export interface PanelSample {
  seed: number;
  sampleId: string;
  completion: boolean;
  steps: number;
  timeMs: number;
  failureReason: string | null;
  tracePath: string;
  error?: string;
  exploration?: PersonaResult["exploration"];
}
export interface PanelRates {
  completed: number;
  total: number;
  scheduled: number;
  excluded: number;
  complete: boolean;
  completionRate: number | null;
  ci95: [number, number];
  method: "wilson-95";
  scope: string;
  /** Hash(scope, task, effective policy config, rollout seed). Deduplicate by sampleId. */
  samples: PanelSample[];
  seeds: number[];
  representativeSuccess?: PersonaResult;
  representativeFailure?: PersonaResult;
}
export interface PanelRun {
  variant: string;
  headline: string;
  completed: number;
  failed: number;
  /** Budget/infrastructure-censored personas are excluded from completed/failed headline counts. */
  unmeasured?: number;
  results: PersonaResult[];
}
export interface PanelReport {
  schemaVersion: 1;
  label: "SIMULATED";
  seed: number;
  task: PanelTask;
  startedAt: string;
  config: PanelConfig;
  dataHandling?: {
    remoteVisionUsed: boolean;
    notice: string;
    providers: string[];
  };
  before: PanelRun;
  after?: PanelRun;
  jsonPath: string;
}
export type PanelAction =
  | { type: "activate"; role: string; name: string }
  | {
      type: "key";
      key:
        | "Tab"
        | "Shift+Tab"
        | "Enter"
        | "Space"
        | "ArrowDown"
        | "ArrowUp"
        | "ArrowLeft"
        | "ArrowRight"
        | "Escape";
    }
  | { type: "click"; x: number; y: number }
  | { type: "type"; text: string }
  | { type: "scroll"; direction: "down" | "up" | "left" | "right" }
  | { type: "wait" }
  | { type: "stop"; reason: string };
