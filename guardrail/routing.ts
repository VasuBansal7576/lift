import { Admin } from "./admin.ts";
import type { SegmentOverride, Snapshot } from "./types.ts";
/** Official priority-only endpoint: future API deliberately protects experiment-managed segment values. */
export async function reorderPriorities(
  admin: Admin,
  s: Snapshot,
  desired: SegmentOverride[],
): Promise<void> {
  const env = await admin.get<{ id: number; project: number }>(
    `environments/${encodeURIComponent(s.scope.environmentKey)}/`,
  );
  if (env.project !== s.scope.project)
    throw new Error("Priority reorder environment mismatch");
  const rows = await admin.list<{
    id: number;
    segment: number;
    environment: number;
    priority: number;
  }>(
    `features/feature-segments/?feature=${s.feature.id}&environment=${env.id}`,
  );
  if (
    rows.length !== desired.length ||
    rows.some(
      (r) =>
        r.environment !== env.id ||
        !desired.some((d) => d.segment.id === r.segment),
    )
  )
    throw new Error("Override membership changed before priority update");
  const priorities = desired.map((d) => d.priority);
  if (
    new Set(priorities).size !== priorities.length ||
    priorities.some((p) => !Number.isSafeInteger(p) || p < 0)
  )
    throw new Error("Priorities must be unique nonnegative integers");
  await admin.request(
    "POST",
    "features/feature-segments/update-priorities/",
    desired.map((d) => ({
      id: rows.find((r) => r.segment === d.segment.id)!.id,
      priority: d.priority,
    })),
  );
}
