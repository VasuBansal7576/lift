import type { CssSelector, PatchSpec } from "../shared/patch-spec.ts";
export interface FixerConfig {
  vision: {
    order: ("gemini" | "local" | "rules" | "needs_description")[];
    maxAltChars: number;
    maxImages: number;
    minPixelRange: number;
    minSpecificWords: number;
    genericWords: string[];
    nonDescriptiveWords: string[];
    local: {
      enabled: boolean;
      baseUrl: string;
      model: string;
      timeoutMs: number;
      maxTokens: number;
      stop: string[];
      threads: number;
      maxSystemLoad: number;
      keepAlive: string;
      prompt: string;
    };
  };
  keyboardRepairLimit: number;
  baselineSamples: number;
  stabilityAttempts: number;
  navigationTimeoutMs: number;
  settleMs: number;
  requestIntervalMs: number;
  maxElements: number;
  maxPatches: number;
  hoverProbeLimit: number;
  keyboardSteps: number;
  stepMs: number;
  targetSize: number;
  contrastRatio: number;
  focusMinContrast: number;
  visualDiffThreshold: number;
  maxVisualChange: number;
  newViolationPenalty: number;
  visualPenalty: number;
  taskWeight: number;
  allowLocal: boolean;
  ocr: {
    enabled: boolean;
    maxImages: number;
    maxWidth: number;
    maxHeight: number;
    minConfidence: number;
    maxWords: number;
    intervalMs: number;
    timeoutMs: number;
  };
  altQualityPolicy: {
    genericWords: string[];
    descriptiveNouns: string[];
    minNouns: number;
  };
  rules: {
    labels: boolean;
    alt: boolean;
    lang: boolean;
    contrast: boolean;
    focus: boolean;
    targets: boolean;
    keyboard: boolean;
  };
  gemini: {
    enabled: boolean;
    model: string;
    maxCalls: number;
    timeoutMs: number;
    prompt: string;
    contextPrompt: string;
    maxOutputTokens: number;
    imagesPerBatch: number;
  };
}
export type Barrier =
  | "blind_sr"
  | "low_vision"
  | "keyboard_motor"
  | "cognitive";
export interface Finding {
  rule: string;
  selector: string;
  help: string;
  source: "axe" | "heuristic";
  groups: Barrier[];
  review?: boolean;
}
export interface ElementEvidence {
  selector: string;
  tag: string;
  id: string;
  css?: CssSelector;
  text: string;
  context: string;
  placeholder: string;
  title: string;
  lang: string;
  langIsDocument?: boolean;
  language?: import("./languages/id.ts").LanguageResult;
  alt: string | null;
  image: boolean;
  imageLoaded?: boolean;
  src?: string;
  href?: string;
  anchorSelector?: string;
  linkText?: string;
  purposeText?: string;
  productName?: string;
  logoBrand?: string;
  isLogo?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  figcaption?: string;
  icon?: string;
  fieldName?: string;
  input: boolean;
  named: boolean;
  role: string;
  color: string;
  background: string | null;
  surroundingBackground?: string | null;
  fontSize: number;
  weight: number;
  width: number;
  height: number;
  clickable: boolean;
  hasClickHandler?: boolean;
  tabIndex: number;
  activationHandler?: boolean;
  failedRules?: string[];
  redundantAlt?: boolean;
  mainCandidate?: boolean;
  hiddenFocusable?: boolean;
}
export interface TaskResult {
  task: string;
  completed: boolean;
  status: "passed" | "failed" | "not_applicable";
  evidence: string[];
  simulation: true;
}
export interface ScanSnapshot {
  findings: Finding[];
  elements: ElementEvidence[];
  axeIncomplete: number;
  tasks: { keyboard: TaskResult; screen_reader: TaskResult };
  tree: string;
  lang: string;
  documentText?: string;
  language?: import("./languages/id.ts").LanguageResult;
  languageHint: string;
  title: string;
}
export interface SiteResult {
  agentReadiness?: import("../agent-readiness/tasks.ts").AgentReadyScore & {
    specDigest: string;
  };
  url: string;
  finalUrl: string;
  scannedAt: string;
  configDigest: string;
  spec: PatchSpec;
  writer: string;
  llmCalls: number;
  before: ScanSnapshot;
  after: ScanSnapshot;
  rejected: string[];
  pending: string[];
  visionSamples?: {
    selector: string;
    image: string;
    alt: string;
    source: string;
    accepted: boolean;
    reason?: string;
  }[];
  altQuality?: {
    scope: string;
    bySource: Record<
      string,
      {
        count: number;
        samples: { alt: string; selector: string; review: boolean }[];
      }
    >;
    needsDescription: number;
    unverifiedDescriptions: number;
    semanticUnfixed: number;
  };
  patchEvidence?: PatchEvidence[];
  candidatePatchCount?: number;
  residuals?: { rule: string; reason: string; count: number }[];
  metrics: {
    violations_before: Record<string, number>;
    violations_after: Record<string, number>;
    barriers_before: Record<Barrier, number>;
    barriers_after: Record<Barrier, number>;
    new_violations_introduced: number;
    task_completion: number;
    patch_count: number;
    worker_cpu_ms_est: number;
    llm_calls: number;
    visual_change: number;
  };
  gate: { passed: boolean; reasons: string[]; status?: "passed" | "blocked" | "unstable" };
  stability?: { baselineDrift: number; maskedPixels: number; samples: number; axeStable: boolean };
  score: number;
  artifacts: Record<string, string>;
}

export interface PatchEvidence {
  selector: string;
  attribute: string;
  value: string;
  source: string;
  review: boolean;
}
