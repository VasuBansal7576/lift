import { Admin, digest } from "./admin.ts";
import type {
  ExperimentAllocation,
  Proposal,
  Snapshot,
  Variant,
} from "./types.ts";
export function rolloutBody(
  target: ExperimentAllocation,
  weights?: Record<string, number>,
  variants?: Variant[],
) {
  const r = target.rollout;
  return {
    enabled: r.enabled,
    rollout_percentage: r.rollout_percentage,
    feature_state_value: r.feature_state_value,
    multivariate_feature_state_values:
      weights && variants
        ? variants
            .filter((v) => v.id !== null)
            .map((v) => ({
              multivariate_feature_option: v.id!,
              percentage_allocation: weights[v.key],
            }))
        : r.multivariate_feature_state_values,
  };
}
export function allocationVariants(
  s: Snapshot,
  target?: ExperimentAllocation,
): Variant[] {
  if (!target) return s.variants;
  const weights = new Map(
    target.rollout.multivariate_feature_state_values.map((v) => [
      v.multivariate_feature_option,
      v.percentage_allocation,
    ]),
  );
  return s.variants.map((v) => ({
    ...v,
    weight:
      v.id === null
        ? 100 - [...weights.values()].reduce((a, b) => a + b, 0)
        : (weights.get(v.id) ?? 0),
  }));
}
export async function resolveExperimentAllocation(
  admin: Admin,
  s: Snapshot,
  id: number,
): Promise<ExperimentAllocation> {
  const e = await admin.get<{
    id: number;
    feature: { id: number } | number;
    status: string;
    experiment_rollout: ExperimentAllocation["rollout"];
  }>(
    `environments/${encodeURIComponent(s.scope.environmentKey)}/experiments/${id}/`,
  );
  if (
    (typeof e.feature === "number" ? e.feature : e.feature.id) !==
      s.feature.id ||
    e.status === "completed" ||
    !e.experiment_rollout
  )
    throw new Error(
      "Experiment does not target this flag, is completed, or has no managed rollout",
    );
  const env = await admin.get<{ id: number }>(
    `environments/${encodeURIComponent(s.scope.environmentKey)}/`,
  );
  const links = await admin.list<{
    segment: number;
    is_system_segment: boolean;
    segment_managed_by: string;
  }>(
    `features/feature-segments/?feature=${s.feature.id}&environment=${env.id}`,
  );
  const r = e.experiment_rollout,
    weights = Object.fromEntries(
      r.multivariate_feature_state_values.map((v) => [
        v.multivariate_feature_option,
        v.percentage_allocation,
      ]),
    );
  const matches = s.state.segment_overrides.filter(
    (o) =>
      links.some(
        (l) =>
          l.segment === o.segment.id &&
          l.is_system_segment &&
          l.segment_managed_by === "experiment",
      ) &&
      o.enabled === r.enabled &&
      digest(o.value) === digest(r.feature_state_value) &&
      digest(Object.fromEntries(o.variants.map((v) => [v.id, v.weight]))) ===
        digest(weights),
  );
  if (matches.length !== 1)
    throw new Error(
      "Cannot uniquely bind the native experiment rollout to an effective managed override; no allocation proposal",
    );
  return {
    id: e.id,
    segmentId: matches[0].segment.id,
    status: e.status,
    rollout: r,
  };
}
export async function verifyExperimentBefore(admin: Admin, p: Proposal) {
  if (p.action.kind === "segment" || !p.action.experiment) return;
  const target = p.action.experiment,
    current = await resolveExperimentAllocation(admin, p.snapshot, target.id);
  if (digest(current) !== digest(target))
    throw new Error(
      "Stale experiment allocation or audience; no writes performed",
    );
}
export async function writeWeights(admin: Admin, p: Proposal, restore = false) {
  if (p.action.kind === "segment") throw new Error("Not a weight action");
  const a = p.action;
  if (a.experiment) {
    const weights =
      a.kind === "reweight"
        ? a.weights
        : Object.fromEntries(
            allocationVariants(p.snapshot, a.experiment).map((v) => [
              v.key,
              v.key === a.variant ? 0 : v.weight,
            ]),
          );
    await admin.request(
      "PATCH",
      `environments/${encodeURIComponent(p.snapshot.scope.environmentKey)}/experiments/${a.experiment.id}/rollout/`,
      rolloutBody(
        a.experiment,
        restore ? undefined : weights,
        p.snapshot.variants,
      ),
    );
    return;
  }
  const variants = p.snapshot.variants
    .filter((v) => v.id !== null)
    .map((v) => ({
      id: v.id!,
      weight: restore
        ? v.weight
        : a.kind === "hold"
          ? v.key === a.variant
            ? 0
            : v.weight
          : a.weights[v.key],
    }));
  await admin.request(
    "PATCH",
    admin.future(p.snapshot.scope.environmentKey, p.snapshot.feature.id),
    {
      environment_default: {
        ...p.snapshot.state.environment_default,
        variants,
      },
    },
  );
}

export async function selectExperimentAllocation(
  admin: Admin,
  s: Snapshot,
  explicit?: string,
) {
  const active = (
    s.experiments as Array<{ id: number; status: string }>
  ).filter((e) => e.status !== "completed");
  if (explicit) return resolveExperimentAllocation(admin, s, Number(explicit));
  if (active.length > 1)
    throw new Error(
      "Multiple native experiments; select --experiment ID before allocation proposals",
    );
  return active.length
    ? resolveExperimentAllocation(admin, s, active[0].id)
    : undefined;
}
export async function verifyExperimentRecovery(
  admin: Admin,
  p: Proposal,
  current: Snapshot,
  alreadyOriginal: boolean,
) {
  if (p.action.kind === "segment" || !p.action.experiment) return;
  const action = p.action;
  const target = action.experiment!,
    actual = await resolveExperimentAllocation(admin, current, target.id);
  const weights =
    action.kind === "reweight"
      ? action.weights
      : Object.fromEntries(
          allocationVariants(p.snapshot, target).map((v) => [
            v.key,
            v.key === action.variant ? 0 : v.weight,
          ]),
        );
  const expected = alreadyOriginal
    ? target
    : {
        ...target,
        rollout: {
          ...target.rollout,
          multivariate_feature_state_values: rolloutBody(
            target,
            weights,
            p.snapshot.variants,
          ).multivariate_feature_state_values,
        },
      };
  if (digest(actual) !== digest(expected))
    throw new Error(
      "Experiment audience/status changed concurrently; automatic compensation refused",
    );
}
