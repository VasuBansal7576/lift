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
  languageDetection: {
    minMatches: number;
    minMargin: number;
    lexicons: Record<string, string[]>;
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
  languageHint: string;
  title: string;
}
export interface SiteResult {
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
  hear?: {
    label: string;
    before: import("./hear.ts").AudioClip;
    after?: import("./hear.ts").AudioClip;
  };
  personaPanel?: import("../panel/types.ts").PanelReport & { specDigest: string };
