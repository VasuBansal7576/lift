import {
  writeWeights,
  rolloutBody,
  verifyExperimentRecovery,
} from "./allocations.ts";
import { reorderPriorities } from "./routing.ts";
import { Admin, digest, snapshot } from "./admin.ts";
import type { FlagState, Proposal, Snapshot } from "./types.ts";
export type Audit = (event: string, detail?: unknown) => Promise<void>;
export interface RecoveryResult {
  status: "compensated_verified" | "already_clean" | "manual_undo_required";
  stateNow: unknown;
  manualUndo: unknown[];
  reason: string;
}
export function stateHash(s: FlagState): string {
  const overrides = [...s.segment_overrides].sort(
    (a, b) =>
      (a as { segment: { id: number } }).segment.id -
      (b as { segment: { id: number } }).segment.id,
  );
  return digest({ ...s, segment_overrides: overrides });
}
export function segmentName(p: Proposal): string {
  if (p.action.kind !== "segment") throw new Error("Not a segment action");
  return `${p.snapshot.feature.name.slice(0, 100)}_lift_${p.action.need}_${p.id}`;
}
function ownedSegment(
  p: Proposal,
  segment: {
    name: string;
    description: string;
    feature?: number;
    rules?: unknown[];
    metadata?: unknown[];
    managed_by?: string;
  },
) {
  if (
    p.action.kind !== "segment" ||
    segment.name !== segmentName(p) ||
    segment.description !== noteFor(p) ||
    segment.feature !== p.snapshot.feature.id ||
    segment.metadata?.length ||
    segment.managed_by
  )
    return false;
  const normalize = (r: any): unknown => ({
    type: r.type,
    rules: (r.rules ?? []).map(normalize),
    conditions: (r.conditions ?? []).map((c: any) => ({
      operator: c.operator,
      property: c.property,
      value: c.value,
    })),
  });
  const trait = {
    blind: "screen_reader",
    keyboard: "keyboard",
    tremor: "motor",
    "low-vision": "low_vision",
    cognitive: "cognitive",
  }[p.action.need];
  return (
    digest((segment.rules ?? []).map(normalize)) ===
    digest([
      {
        type: "ALL",
        rules: [],
        conditions: [
          { operator: "EQUAL", property: "lift_need", value: trait },
        ],
      },
    ])
  );
}
export function noteFor(p: Proposal): string {
  return `[Lift Guardrail SIMULATED ${p.id}] ${p.action.kind}; ${p.reason.slice(0, 300)}`;
}
export function descriptionFor(p: Proposal): string {
  return [p.snapshot.feature.description, noteFor(p)]
    .filter(Boolean)
    .join("\n");
}
export function expectedSegmentState(p: Proposal, id: number): FlagState {
  if (p.action.kind !== "segment") throw new Error("Not a segment action");
  const action = p.action;
  const selected = p.snapshot.variants.find((v) => v.key === action.variant)!;
  return {
    environment_default: p.snapshot.state.environment_default,
    segment_overrides: [
      ...p.snapshot.state.segment_overrides.map((x) => ({
        ...x,
        priority: (x as { priority: number }).priority + 1,
      })),
      {
        segment: { id },
        priority: 0,
        enabled:
          selected.id === null
            ? (p.snapshot.controlEnabled ??
              p.snapshot.state.environment_default.enabled)
            : true,
        value:
          selected.value === null
            ? null
            : {
                type:
                  typeof selected.value === "number"
                    ? "integer"
                    : typeof selected.value === "boolean"
                      ? "boolean"
                      : "string",
                value: String(selected.value),
              },
        variants: p.snapshot.variants
          .filter((v) => v.id !== null)
          .map((v) => ({
            id: v.id!,
            weight: v.key === selected.key ? 100 : 0,
          })),
      },
    ],
  };
}
export function appendedSegmentState(p: Proposal, id: number): FlagState {
  const expected = expectedSegmentState(p, id),
    created = expected.segment_overrides.find((x) => x.segment.id === id)!;
  return {
    environment_default: p.snapshot.state.environment_default,
    segment_overrides: [
      ...p.snapshot.state.segment_overrides,
      {
        ...created,
        priority:
          Math.max(
            -1,
            ...p.snapshot.state.segment_overrides.map((x) => x.priority),
          ) + 1,
      },
    ],
  };
}
export function expectedWeightState(p: Proposal): FlagState {
  if (p.action.kind === "segment") throw new Error("Not a weight action");
  const action = p.action;
  const weights = (prior: Array<{ id: number; weight: number }>) =>
    prior.map((v) => ({
      id: v.id,
      weight:
        action.kind === "hold"
          ? p.snapshot.variants.find((x) => x.id === v.id)?.key ===
            action.variant
            ? 0
            : v.weight
          : action.weights[p.snapshot.variants.find((x) => x.id === v.id)!.key],
    }));
  if (action.experiment)
    return {
      ...p.snapshot.state,
      segment_overrides: p.snapshot.state.segment_overrides.map((o) =>
        o.segment.id === action.experiment!.segmentId
          ? { ...o, variants: weights(o.variants) }
          : o,
      ),
    };
  return {
    ...p.snapshot.state,
    environment_default: {
      ...p.snapshot.state.environment_default,
      variants: weights(p.snapshot.state.environment_default.variants),
    },
  };
}
/** Compensation is covered by the typed, hash-bound proposal. Never undo concurrent unknown changes. */
export async function compensate(
  admin: Admin,
  p: Proposal,
  createdSegment: number | undefined,
  log: Audit,
  uncertainCreation = false,
): Promise<RecoveryResult> {
  const before = p.snapshot,
    featurePath = `projects/${before.scope.project}/features/${before.feature.id}/`,
    segmentPath =
      createdSegment === undefined
        ? null
        : `projects/${before.scope.project}/segments/${createdSegment}/`;
  const manualUndo: unknown[] = [
    ...(createdSegment === undefined
      ? []
      : [
          {
            method: "DELETE",
            path:
              admin.future(before.scope.environmentKey, before.feature.id) +
              `segment-overrides/${createdSegment}/`,
            condition:
              "Only this apply-owned override; verify it has not been edited by another operator",
          },
          {
            method: "DELETE",
            path: segmentPath,
            condition:
              "Only the segment created by this apply; verify no other feature uses it",
          },
        ]),
    ...(p.action.kind !== "segment" && !p.action.experiment
      ? [
          {
            method: "PATCH",
            path: admin.future(before.scope.environmentKey, before.feature.id),
            body: { environment_default: before.state.environment_default },
            condition:
              "Restore only this apply-owned environment default; preserve all segment overrides",
          },
        ]
      : []),
    {
      method: "PATCH",
      path: featurePath,
      body: { description: before.feature.description },
      condition:
        "Restore the previous description only if no other operator edited it",
    },
  ];
  if (p.action.kind !== "segment" && p.action.experiment)
    manualUndo.unshift({
      method: "PATCH",
      path: `environments/${encodeURIComponent(before.scope.environmentKey)}/experiments/${p.action.experiment.id}/rollout/`,
      body: rolloutBody(p.action.experiment),
      condition:
        "Restore only if this experiment audience/rollout still matches the approved apply; leave other experiment configuration intact",
    });
  let current: Snapshot | undefined;
  let segmentNow: unknown;
  const summary = async (
    status: RecoveryResult["status"],
    reason: string,
  ): Promise<RecoveryResult> => {
    const steps = [...manualUndo];
    if (status === "manual_undo_required") {
      try {
        current = await snapshot(admin, before.scope);
      } catch {}
      if (segmentPath) {
        try {
          segmentNow = await admin.get(segmentPath);
        } catch {
          segmentNow = "Absent or could not be read; inspect native audit log";
        }
      }
      if (
        p.action.kind === "segment" &&
        before.state.segment_overrides.length
      ) {
        try {
          const env = await admin.get<{ id: number }>(
            `environments/${encodeURIComponent(before.scope.environmentKey)}/`,
          );
          const path = `features/feature-segments/?feature=${before.feature.id}&environment=${env.id}`;
          const rows = await admin.list<{
              id: number;
              segment: number;
              priority: number;
            }>(path),
            prior = new Map(
              before.state.segment_overrides.map((o) => [
                o.segment.id,
                o.priority,
              ]),
            );
          const end = Math.max(-1, ...prior.values()) + 1;
          const body = rows.map((r) => ({
            id: r.id,
            priority:
              r.segment === createdSegment
                ? end
                : (prior.get(r.segment) ?? r.priority),
          }));
          steps.unshift({
            method: "POST",
            path: "features/feature-segments/update-priorities/",
            body,
            currentLinks: rows,
            condition:
              "After reviewing concurrent edits, restore these priorities BEFORE deleting the apply-owned override; IDs refer to this current feature version. Re-read links if state changes.",
          });
        } catch {
          steps.unshift({
            method: "GET",
            path: `environments/${encodeURIComponent(before.scope.environmentKey)}/`,
            then: `Use its id to GET features/feature-segments/?feature=${before.feature.id}&environment=ID; map each segment to its current feature-segment id before POST features/feature-segments/update-priorities/`,
            priorPriorities: before.state.segment_overrides.map((o) => ({
              segment: o.segment.id,
              priority: o.priority,
            })),
            condition:
              "Current feature-segment IDs could not be read; do not guess IDs or edit protected experiment values through the future API",
          });
        }
      }
    }
    return {
      status,
      reason,
      stateNow: current
        ? {
            featureId: current.feature.id,
            description: current.feature.description,
            state: current.state,
            experimentContext: current.experimentContext,
            createdSegment,
            segmentNow,
          }
        : {
            unknown: "Could not re-read Flagsmith; inspect native audit log",
            createdSegment,
            segmentNow,
          },
      manualUndo: status === "manual_undo_required" ? steps : [],
    };
  };
  if (uncertainCreation)
    manualUndo.unshift({
      method: "GET",
      path: `projects/${before.scope.project}/segments/`,
      condition: `Find segment named ${p.action.kind === "segment" ? segmentName(p) : p.id}; verify native audit ownership before deletion. A timed-out creation may have committed.`,
    });
  await log("compensation_started", { createdSegment });
  try {
    current = await snapshot(admin, before.scope);
    if (segmentPath) {
      const owned = await admin.get<any>(segmentPath);
      segmentNow = owned;
      if (!ownedSegment(p, owned))
        return summary(
          "manual_undo_required",
          "Created segment definition or metadata changed; automatic compensation refused",
        );
    }
    const description = current.feature.description;
    if (
      description !== before.feature.description &&
      description !== descriptionFor(p)
    )
      return summary(
        "manual_undo_required",
        "Description changed concurrently; automatic compensation refused",
      );
    const clean = stateHash(current.state) === stateHash(before.state);
    const expected =
      p.action.kind === "segment"
        ? createdSegment === undefined
          ? undefined
          : expectedSegmentState(p, createdSegment)
        : expectedWeightState(p);
    const ownedAppend =
      p.action.kind === "segment" &&
      createdSegment !== undefined &&
      stateHash(current.state) ===
        stateHash(appendedSegmentState(p, createdSegment));
    if (
      !clean &&
      !ownedAppend &&
      (!expected || stateHash(current.state) !== stateHash(expected))
    )
      return summary(
        "manual_undo_required",
        "Effective routing changed concurrently or response is ambiguous; automatic compensation refused",
      );
    await verifyExperimentRecovery(admin, p, current, clean);
    if (!clean) {
      if (p.action.kind === "segment") {
        await admin.request(
          "DELETE",
          admin.future(before.scope.environmentKey, before.feature.id) +
            `segment-overrides/${createdSegment}/`,
        );
        await log("owned_override_removed", { segment: createdSegment });
        // A first-priority insertion shifts existing priorities. Restore only those prior priorities.
        if (before.state.segment_overrides.length && !ownedAppend)
          await reorderPriorities(
            admin,
            before,
            before.state.segment_overrides,
          );
      } else await writeWeights(admin, p, true);
      await log("effective_state_restored");
    }
    if (segmentPath) {
      const segment = await admin.get<any>(segmentPath);
      if (!ownedSegment(p, segment))
        return summary(
          "manual_undo_required",
          "Created segment was edited; refusing deletion",
        );
      const uses = await admin.list(segmentPath + "associated-features/");
      // Cloud lists the feature-scoped owner even after its last override is
      // removed. That association is not use by another feature. Require an
      // explicit global no-overrides readback before accepting this case.
      const ownerOnly = segment.feature === before.feature.id &&
        segment.has_overrides === false &&
        uses.every((use: any) =>
          (typeof use.feature === "number" ? use.feature : use.feature?.id) === before.feature.id);
      if ((uses.length && !ownerOnly) || segment.has_overrides === true)
        return summary(
          "manual_undo_required",
          "Created segment is now used by another feature; refusing deletion",
        );
      await admin.request("DELETE", segmentPath);
      await log("owned_segment_removed", { segment: createdSegment });
    }
    const liveFeature = await admin.get<{ description: string | null }>(
      featurePath,
    );
    if (liveFeature.description === descriptionFor(p)) {
      await admin.request("PATCH", featurePath, {
        description: before.feature.description,
      });
      await log("description_restored");
    } else if (liveFeature.description !== before.feature.description)
      return summary(
        "manual_undo_required",
        "Description changed during compensation; refusing overwrite",
      );
    current = await snapshot(admin, before.scope);
    if (
      current.feature.description !== before.feature.description ||
      stateHash(current.state) !== stateHash(before.state) ||
      digest(current.experimentContext) !== digest(before.experimentContext)
    )
      return summary(
        "manual_undo_required",
        "Compensation completed but re-read differs from the prior effective state",
      );
    if (uncertainCreation)
      return summary(
        "manual_undo_required",
        "Flag state is restored, but a timed-out segment creation has unknown outcome; inspect the exact name in native audit before deleting.",
      );
    await log("compensated_verified", { fingerprint: current.fingerprint });
    return summary(
      "compensated_verified",
      "Created resources removed and prior description/effective routing verified by a clean re-read. Native audit history remains.",
    );
  } catch (e) {
    await log("compensation_failed", {
      reason: e instanceof Error ? e.message : "Unknown error",
    });
    try {
      current = await snapshot(admin, before.scope);
    } catch {}
    return summary(
      "manual_undo_required",
      "Compensation could not be verified. Inspect state now and the exact conditional undo steps.",
    );
  }
}
