import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { Admin, ApiError, digest, snapshot } from "./admin.ts";
import {
  allocationVariants,
  verifyExperimentBefore,
  writeWeights,
} from "./allocations.ts";
import { reorderPriorities } from "./routing.ts";
import {
  appendedSegmentState,
  compensate,
  descriptionFor,
  noteFor,
  segmentName,
  expectedSegmentState,
  expectedWeightState,
  stateHash,
} from "./recovery.ts";
import { PERSONAS } from "../panel/types.ts";
import type {
  Action,
  Proposal,
  Snapshot,
  Variant,
  GateEvidence,
} from "./types.ts";
export function proposalId(p: Omit<Proposal, "id"> | Proposal): string {
  const { id: _, ...body } = p as Proposal;
  return digest(body).slice(0, 20);
}
export function propose(
  s: Snapshot,
  action: Action,
  reason: string,
  maxStepPoints = 10,
  gates: GateEvidence[] = [],
  evidenceDigest?: string,
): Proposal {
  const now = Date.now(),
    p: Proposal = {
      evidenceDigest,
      recovery: "compensate-owned-or-manual",
      schemaVersion: 1,
      label: "SIMULATED",
      id: "",
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 3600000).toISOString(),
      snapshot: s,
      action,
      reason,
      maxStepPoints,
      gates,
    };
  p.id = proposalId(p);
  validate(p);
  return p;
}
function variant(p: Proposal, key: string): Variant {
  const v = p.snapshot.variants.find((v) => v.key === key);
  if (!v) throw new Error("Unknown variant");
  return v;
}
export function validate(p: Proposal) {
  if (p.evidenceDigest && !/^[a-f0-9]{64}$/.test(p.evidenceDigest))
    throw new Error("Invalid evidence digest");
  if (p.recovery !== "compensate-owned-or-manual")
    throw new Error(
      "Proposal must explicitly authorize owned-change compensation",
    );
  if (
    p.schemaVersion !== 1 ||
    p.label !== "SIMULATED" ||
    p.id !== proposalId(p)
  )
    throw new Error("Proposal hash mismatch");
  if (
    !Number.isFinite(Date.parse(p.expiresAt)) ||
    Date.parse(p.expiresAt) < Date.now()
  )
    throw new Error("Proposal expired; rescan");
  if (
    digest({
      scope: p.snapshot.scope,
      feature: p.snapshot.feature,
      state: p.snapshot.state,
      experimentContext: p.snapshot.experimentContext,
    }) !== p.snapshot.fingerprint
  )
    throw new Error("Snapshot hash mismatch");
  if (p.action.kind === "segment") {
    if (!PERSONAS.includes(p.action.need)) throw new Error("Unknown need");
    variant(p, p.action.variant);
  } else if (p.action.kind === "hold") {
    if (p.action.variant === "$control")
      throw new Error(
        "Cannot hold the implicit control; select an explicit variant",
      );
    variant(p, p.action.variant);
  } else if (p.action.kind === "reweight") {
    const entries = Object.entries(p.action.weights);
    if (
      entries.length !== p.snapshot.variants.length ||
      !Number.isFinite(p.maxStepPoints) ||
      p.maxStepPoints <= 0 ||
      p.maxStepPoints > 100
    )
      throw new Error("Invalid reweight bounds");
    if (Math.abs(entries.reduce((n, [, w]) => n + w, 0) - 100) > 1e-6)
      throw new Error("Weights must sum to 100");
    for (const [key, w] of entries) {
      const v = allocationVariants(p.snapshot, p.action.experiment).find(
        (v) => v.key === key,
      )!;
      variant(p, key);
      if (
        !Number.isFinite(w) ||
        w < 0 ||
        w > 100 ||
        Math.abs(w - v.weight) > p.maxStepPoints + 1e-6
      )
        throw new Error("Weight exceeds bounded step");
    }
  } else throw new Error("Unsupported action");
  const increasing =
    p.action.kind === "segment"
      ? [variant(p, p.action.variant)]
      : p.action.kind === "reweight"
        ? allocationVariants(p.snapshot, p.action.experiment).filter(
            (v) =>
              p.action.kind === "reweight" &&
              p.action.weights[v.key] > v.weight + 1e-6,
          )
        : [];
  for (const v of increasing) {
    // The implicit control is the original page (fail-open), not a newly deployed candidate.
    if (v.id === null) continue;
    const g = p.gates?.find(
      (g) =>
        g.variant === v.key &&
        g.passed &&
        g.violations.length === 0 &&
        g.snapshotFingerprint === p.snapshot.fingerprint &&
        g.valueHash === digest(v.value),
    );
    if (
      !g ||
      !Number.isFinite(Date.parse(g.checkedAt)) ||
      Date.now() - Date.parse(g.checkedAt) > 3600000
    )
      throw new Error(
        "No fresh passing axe gate for increased candidate traffic",
      );
  }
}
export interface ApprovalIo {
  isTTY: boolean;
  readLine: () => Promise<string>;
  write: (line: string) => void;
}
export function tty(): ApprovalIo {
  return {
    isTTY: !!stdin.isTTY,
    write: (s) => stdout.write(s),
    readLine: async () => {
      const rl = readline.createInterface({ input: stdin, output: stdout });
      try {
        return await rl.question("");
      } finally {
        rl.close();
      }
    },
  };
}
export async function requireApproval(
  id: string,
  summary: string,
  io: ApprovalIo = tty(),
): Promise<void> {
  if (!/^[a-f0-9]{20}$/.test(id)) throw new Error("Invalid approval hash");
  if (!io.isTTY) throw new Error("Approval requires an interactive TTY");
  io.write(`SIMULATED proposal ${id}\n${summary}\nType APPROVE ${id}:\n`);
  if ((await io.readLine()) !== `APPROVE ${id}`)
    throw new Error("Approval phrase mismatch; no writes performed");
}
export async function approve(
  p: Proposal,
  io: ApprovalIo = tty(),
): Promise<void> {
  validate(p);
  await requireApproval(
    p.id,
    `${p.snapshot.scope.baseUrl} · project ${p.snapshot.scope.project} · flag ${p.snapshot.scope.flag} · environment ${p.snapshot.scope.environmentKey}\n${JSON.stringify(p.action)}\n${p.reason}\nRecovery: compensate only this apply-owned changes if still provable; otherwise print exact state now and manual undo. Insertion at priority 0 shifts existing priorities by one.`,
    io,
  );
}
export const NEED_TRAIT = {
  blind: "screen_reader",
  keyboard: "keyboard",
  tremor: "motor",
  "low-vision": "low_vision",
  cognitive: "cognitive",
} as const;
export async function applyProposal(
  admin: Admin,
  p: Proposal,
  auditPath: string,
  io: ApprovalIo = tty(),
): Promise<void> {
  validate(p);
  if (admin.baseUrl !== p.snapshot.scope.baseUrl)
    throw new Error("Proposal targets another Admin API");
  await approve(p, io);
  validate(p);
  const current = await snapshot(admin, p.snapshot.scope);
  if (
    current.fingerprint !== p.snapshot.fingerprint ||
    digest(current.variants) !== digest(p.snapshot.variants)
  )
    throw new Error("Stale proposal; flag state changed; no writes performed");
  await verifyExperimentBefore(admin, p);
  if (
    p.action.kind !== "segment" &&
    !p.action.experiment &&
    (current.experimentContext ||
      !current.experimentsAvailable ||
      (current.experiments as Array<{ status: string }>).some(
        (e) => e.status !== "completed",
      )) &&
    current.state.segment_overrides.length
  )
    throw new Error(
      "Native experiment audience overrides require an explicit bound experiment allocation; no writes performed",
    );
  await mkdir(dirname(auditPath), { recursive: true });
  const log = async (event: string, detail: unknown = {}) =>
    appendFile(
      auditPath,
      JSON.stringify({
        at: new Date().toISOString(),
        id: p.id,
        label: "SIMULATED",
        event,
        action: p.action,
        detail,
      }) + "\n",
      { mode: 0o600 },
    );
  await log("approved", {
    fingerprint: p.snapshot.fingerprint,
    evidenceDigest: p.evidenceDigest,
    recovery: p.recovery,
  });
  const note = noteFor(p);
  let createdSegment: number | undefined;
  let stage = "description";
  try {
    // Note first: even partial writes remain visible in the native audit log and feature metadata.
    await admin.request(
      "PATCH",
      `projects/${current.scope.project}/features/${current.feature.id}/`,
      { description: descriptionFor(p) },
    );
    await log("description_written");
    const envDefault = current.state.environment_default;
    if (p.action.kind === "segment") {
      stage = "segment";
      const selected = variant(p, p.action.variant);
      const segment = await admin.request<{
        id: number;
      }>("POST", `projects/${current.scope.project}/segments/`, {
        name: segmentName(p),
        feature: current.feature.id,
        description: note,
        rules: [
          {
            type: "ALL",
            rules: [],
            conditions: [
              {
                operator: "EQUAL",
                property: "lift_need",
                value: NEED_TRAIT[p.action.need],
              },
            ],
          },
        ],
      });
      createdSegment = segment.id;
      await log("segment_created", { segment: segment.id });
      stage = "segment_override";
      const appended = appendedSegmentState(p, segment.id),
        created = appended.segment_overrides.find(
          (x) => x.segment.id === segment.id,
        )!;
      // Append at a free nonnegative priority, preserving system-managed experiment values.
      await admin.request(
        "PATCH",
        admin.future(current.scope.environmentKey, current.feature.id),
        { segment_overrides: [created] },
      );
      if (current.state.segment_overrides.length) {
        stage = "priority_reorder";
        const check = await snapshot(admin, current.scope);
        if (
          stateHash(check.state) !== stateHash(appended) ||
          check.feature.description !== descriptionFor(p)
        )
          throw new Error(
            "Routing changed concurrently before priority reorder",
          );
        await reorderPriorities(
          admin,
          current,
          expectedSegmentState(p, segment.id).segment_overrides,
        );
        await log("priorities_reordered");
      }
      await log("segment_override_written", {
        segment: segment.id,
        variant: selected.key,
      });
    } else {
      stage = "weights";
      await writeWeights(admin, p);
      await log("weights_written");
    }
    stage = "verify";
    const verified = await snapshot(admin, p.snapshot.scope);
    const expected =
      p.action.kind === "segment"
        ? expectedSegmentState(p, createdSegment!)
        : expectedWeightState(p);
    if (
      verified.feature.description !== descriptionFor(p) ||
      stateHash(verified.state) !== stateHash(expected)
    )
      throw new Error(
        "Native write verification failed; requested effective state was not published",
      );
    await log("applied", { fingerprint: verified.fingerprint });
  } catch (error) {
    const recoveryLog = async (event: string, detail: unknown = {}) => {
      try {
        await log(event, detail);
      } catch {
        try {
          io.write(
            "Audit file unavailable during recovery; inspect native Flagsmith audit log.\n",
          );
        } catch {}
      }
    };
    await recoveryLog("partial_failure", {
      stage,
      reason: error instanceof Error ? error.message : "Unknown failure",
    });
    const recovery = await compensate(
      admin,
      p,
      createdSegment,
      recoveryLog,
      stage === "segment" &&
        createdSegment === undefined &&
        !(error instanceof ApiError),
    );
    await recoveryLog("recovery_summary", recovery);
    io.write(
      `APPLY FAILED at ${stage}\nstate now / manual undo:\n${JSON.stringify(recovery, null, 2)}\n`,
    );
    throw new Error(
      `Write failed at ${stage}; recovery: ${recovery.status}; inspect audit before retrying`,
    );
  }
}
