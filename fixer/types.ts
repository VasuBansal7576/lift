import type { CssSelector, PatchSpec } from "../shared/patch-spec.ts";
export interface FixerConfig {
  fingerprints: { enabled: boolean; learn: boolean; path: string };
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
  "blind_sr" | "low_vision" | "keyboard_motor" | "cognitive";
export interface Finding {
  rule: string;
  selector: string;
  nodeDocument?: string;
  nodeKey?: string; // actual DOM node identity, independent of axe selector spelling
  help: string;
  source: "axe" | "heuristic";
  groups: Barrier[];
  review?: boolean;
}
export interface StructuralNode {
  tag: string;
  role: string;
  attributes: string[];
  inputType?: string;
  children: { tag: string; role: string }[];
  ancestors: { tag: string; role: string }[];
}
export interface ElementEvidence {
  structure?: StructuralNode;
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
  languageContext?: string;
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
  reading?: import("./hear.ts").TreeReading;
  findings: Finding[];
  elements: ElementEvidence[];
  axeIncomplete: number;
  tasks: { keyboard: TaskResult; screen_reader: TaskResult };
  tree: string;
  lang: string;
  documentText?: string;
  languageSample?: string;
  language?: import("./languages/id.ts").LanguageResult;
  languageHint: string;
  title: string;
}
export interface SiteResult {
  personaPanel?: import("../panel/types.ts").PanelReport & { specDigest: string };
  native?: {
    directory: string;
    htmlDigest: string;
    csp: string;
    specDigest: string;
    gate: NonNullable<import("./native.ts").NativeBundle["gate"]>;
  };
  fingerprints?: Omit<
    import("./fingerprints.ts").FingerprintMatches,
    "matchedOps"
  > & { learnedEntries: number; gatedHits: number };
  timing?: import("./profile.ts").PipelineProfile;
  hear?: import("./hear.ts").PageAudio;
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
  gate: {
    passed: boolean;
    reasons: string[];
    status?: "passed" | "blocked" | "unstable";
  };
  stability?: {
    baselineDrift: number;
    maskedPixels: number;
    samples: number;
    axeStable: boolean;
    /** False once any untreated sample disagrees; later convergence cannot reset it. */
    untreatedAxeStable?: boolean;
    /** Raw final-control-to-candidate additions, including unattributed unstable findings. */
    observedNewAxeFindings?: number;
  };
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
