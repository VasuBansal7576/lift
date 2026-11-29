import type { PanelReport, PersonaId, RunPanelInput } from "../panel/types.ts";
export type RunPanel = (input: RunPanelInput) => Promise<PanelReport>;
export type Value = string | number | boolean | null;
export interface Variant {
  id: number | null;
  key: string;
  value: Value;
  weight: number;
}
export interface Feature {
  id: number;
  name: string;
  description: string | null;
  type: string;
  multivariate_options: Array<{
    id: number;
    key?: string;
    type?: string;
    string_value?: string;
    integer_value?: number;
    boolean_value?: boolean;
  }>;
}
export interface SegmentOverride {
  segment: { id: number };
  priority: number;
  enabled: boolean;
  value: { type: string; value: string } | null;
  variants: Array<{ id: number; weight: number }>;
}
export interface FlagState {
  environment_default: {
    enabled: boolean;
    value: {
      type: string;
      value: string;
    } | null;
    variants: Array<{
      id: number;
      weight: number;
    }>;
  };
  segment_overrides: SegmentOverride[];
}
export interface Scope {
  baseUrl: string;
  project: number;
  environmentKey: string;
  flag: string;
  experiment?: number;
}
export interface Snapshot {
  experimentContext?: Omit<ExperimentAllocation, "segmentId">;
  controlEnabled?: boolean;
  scope: Scope;
  feature: Feature;
  state: FlagState;
  variants: Variant[];
  fingerprint: string;
  experiments: unknown[];
  experimentsAvailable: boolean;
}
export interface Counts {
  unknown?: number;
  replaysExcluded?: number;
  incomplete?: boolean;
  sampling?: {
    method: "wilson-95";
    scope: string;
    policy: string;
    ci95: [number, number];
    duplicatesExcluded: number;
    excludedInfrastructure: number;
    complete: boolean;
    seeds: number[];
  };
  successes: number;
  n: number;
  errors: number;
}
export interface Posterior extends Counts {
  rate: number | null;
  mean: number;
  ci: [number, number];
  probabilityBest: number;
}
export interface Decision {
  status: "winner" | "not_enough_data";
  variant: string | null;
  reason: string;
}
export interface Scorecard {
  need: PersonaId | "overall";
  variants: Record<string, Posterior>;
  decision: Decision;
}
export interface Breach {
  need: PersonaId;
  variant: string;
  rate: number;
  controlRate: number | null;
  reasons: string[];
  fallback: string | null;
}
export interface GuardrailConfig {
  completionThreshold: number;
  maxDrop: number;
  minBreachSamples: number;
  minWinnerSamples: number;
  winnerProbability: number;
  credibleMass: number;
  draws: number;
  maxStepPoints: number;
  seed: number;
  trials: number;
}
export interface GateEvidence {
  snapshotFingerprint: string;
  variant: string;
  valueHash: string;
  url: string;
  checkedAt: string;
  passed: boolean;
  violations: string[];
}
export interface Report {
  schemaVersion: 1;
  label: "SIMULATED";
  createdAt: string;
  snapshot: Snapshot;
  panelRevision?: string;
  config: GuardrailConfig;
  control: string;
  gates: GateEvidence[];
  cards: Scorecard[];
  breaches: Breach[];
  panels: Array<{
    variant: string;
    seed: number;
    report: PanelReport;
  }>;
  limitations: string[];
}
export interface ExperimentAllocation {
  id: number;
  segmentId: number;
  status: string;
  rollout: {
    enabled: boolean;
    rollout_percentage: number;
    feature_state_value: { type: string; value: string };
    multivariate_feature_state_values: Array<{
      multivariate_feature_option: number;
      percentage_allocation: number;
    }>;
    audience?: unknown;
  };
}
export type Action =
  | {
      kind: "segment";
      need: PersonaId;
      variant: string;
    }
  | {
      kind: "hold";
      experiment?: ExperimentAllocation;
      variant: string;
    }
  | {
      kind: "reweight";
      experiment?: ExperimentAllocation;
      weights: Record<string, number>;
    };
export interface Proposal {
  evidenceDigest?: string;
  recovery: "compensate-owned-or-manual";
  schemaVersion: 1;
  label: "SIMULATED";
  id: string;
  createdAt: string;
  expiresAt: string;
  snapshot: Snapshot;
  action: Action;
  reason: string;
  maxStepPoints: number;
  gates: GateEvidence[];
}
