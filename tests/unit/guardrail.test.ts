import { describe, it, expect } from "vitest";
import {
  config,
  score,
  thompsonWeights,
  overallScore,
} from "../../guardrail/stats.ts";
import {
  Admin,
  digest,
  snapshot,
  type ApiError,
} from "../../guardrail/admin.ts";
import { addMeasurement, ledger } from "../../guardrail/measurements.ts";
import { expectedSegmentState } from "../../guardrail/recovery.ts";
import { allocationVariants } from "../../guardrail/allocations.ts";
import {
  approve,
  applyProposal,
  propose,
  validate,
} from "../../guardrail/proposals.ts";
import { forcedFlags, scan } from "../../guardrail/scan.ts";
import { panelSourceRevision } from "../../guardrail/panel-revision.ts";
import type {
  Counts,
  Snapshot,
  RunPanel,
  Proposal,
} from "../../guardrail/types.ts";
import {
  PERSONAS,
  type PanelConfig,
  type PersonaResult,
} from "../../panel/types.ts";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
function fixture(): Snapshot {
  const scope = {
    baseUrl: "https://admin.example/api/v1",
    project: 1,
    environmentKey: "public-key",
    flag: "some_experiment",
  };
  const feature = {
    id: 3,
    name: scope.flag,
    description: "Original owner note",
    type: "MULTIVARIATE",
    multivariate_options: [
      { id: 4, key: "next", type: "unicode", string_value: "new-layout" },
    ],
  };
  const state = {
    environment_default: {
      enabled: true,
      value: { type: "string", value: "old-layout" },
      variants: [{ id: 4, weight: 50 }],
    },
    segment_overrides: [],
  };
  return {
    scope,
    feature,
    state,
    variants: [
      { id: null, key: "$control", value: "old-layout", weight: 50 },
      { id: 4, key: "next", value: "new-layout", weight: 50 },
    ],
    experiments: [],
    experimentsAvailable: true,
    fingerprint: digest({ scope, feature, state }),
  };
}
const counts = (successes: number, n: number, errors = 0): Counts => ({
  successes,
  n,
  errors,
});
const io = (line: string, isTTY = true) => ({
  isTTY,
  readLine: async () => line,
  write: () => {},
});
describe("Guardrail Bayesian per-need decisions", () => {
  it("keeps zero/small/equal samples inconclusive, with wide prior intervals", () => {
    const c = config();
    for (const [a, b] of [
      [counts(0, 0), counts(0, 0)],
      [counts(1, 1), counts(0, 1)],
      [counts(50, 100), counts(50, 100)],
    ])
      expect(score("keyboard", { a, b }, c).decision.status).toBe(
        "not_enough_data",
      );
    const s = score("blind", { a: counts(0, 0) }, c).variants.a;
    expect(s.rate).toBe(null);
    expect(s.ci[0]).toBeLessThan(0.04);
    expect(s.ci[1]).toBeGreaterThan(0.96);
  });
  it("selects opposite winners for different needs and reports n and intervals", () => {
    const c = config();
    const keyboard = score(
        "keyboard",
        { a: counts(95, 100), b: counts(5, 100) },
        c,
      ),
      overall = score(
        "overall",
        { a: counts(300, 1000), b: counts(700, 1000) },
        c,
      );
    expect(keyboard.decision.variant).toBe("a");
    expect(overall.decision.variant).toBe("b");
    expect(keyboard.variants.a.n).toBe(100);
    expect(keyboard.variants.a.ci[0]).toBeGreaterThan(0.85);
  });
  it("does not call a winner when infrastructure failed", () =>
    expect(
      score("blind", { a: counts(95, 100, 1), b: counts(5, 100) }, config())
        .decision.variant,
    ).toBe(null));
  it("rejects invalid counts and unsafe tunables", () => {
    expect(() => score("blind", { a: counts(3, 2) }, config())).toThrow();
    expect(() => config({ maxStepPoints: 0 })).toThrow();
    expect(() => config({ trials: 101 })).toThrow();
  });
  it("bounds Thompson movement and preserves total, with a dry-run output only", () => {
    const s = fixture(),
      card = score(
        "overall",
        { $control: counts(10, 100), next: counts(90, 100) },
        config(),
      );
    const weights = thompsonWeights(s.variants, card, 7);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(
      100,
      10,
    );
    for (const v of s.variants)
      expect(Math.abs(weights[v.key] - v.weight)).toBeLessThanOrEqual(7.000001);
    expect(() =>
      thompsonWeights(
        s.variants,
        score(
          "overall",
          { $control: counts(0, 0), next: counts(0, 0) },
          config(),
        ),
        10,
      ),
    ).toThrow("Not enough data");
  });
});
describe("Guardrail production boundary", () => {
  it("requires a real TTY and the exact content-bound id", async () => {
    const p = propose(
      fixture(),
      { kind: "segment", need: "keyboard", variant: "$control" },
      "Measured keyboard lockout",
    );
    await expect(approve(p, io(`APPROVE ${p.id}`, false))).rejects.toThrow(
      "TTY",
    );
    await expect(approve(p, io("APPROVE wrong"))).rejects.toThrow("mismatch");
    await expect(approve(p, io(`APPROVE ${p.id}`))).resolves.toBeUndefined();
    p.action = { kind: "hold", variant: "next" };
    expect(() => validate(p)).toThrow("hash");
  });
  it("does no network writes on refusal or changed flag state", async () => {
    const s = fixture(),
      p = propose(s, { kind: "hold", variant: "next" }, "Measured lockout"),
      methods: string[] = [];
    const transport: typeof fetch = async (_input, init) => {
      methods.push(init?.method ?? "GET");
      throw new Error("read interrupted");
    };
    const admin = new Admin(s.scope.baseUrl, "not-a-real-token", transport);
    await expect(
      applyProposal(admin, p, "/tmp/unused-s13", io("APPROVE wrong")),
    ).rejects.toThrow("mismatch");
    expect(methods).toEqual([]);
    await expect(
      applyProposal(admin, p, "/tmp/unused-s13", io(`APPROVE ${p.id}`)),
    ).rejects.toThrow("read interrupted");
    expect(methods).toEqual(["GET"]);
  });
  it("rejects stale proposal with no PATCH/POST and preserves secret-free errors", async () => {
    const s = fixture(),
      p = propose(s, { kind: "hold", variant: "next" }, "Measured lockout"),
      methods: string[] = [];
    const transport: typeof fetch = async (input, init) => {
      methods.push(init?.method ?? "GET");
      const u = new URL(String(input));
      let data: unknown = [];
      if (u.pathname.endsWith("/features/")) data = [s.feature];
      else if (u.pathname.includes("__future__"))
        data = {
          ...s.state,
          environment_default: {
            ...s.state.environment_default,
            enabled: false,
          },
        };
      else if (u.pathname.endsWith("/public-key/")) data = { project: 1 };
      return new Response(JSON.stringify(data));
    };
    await expect(
      applyProposal(
        new Admin(s.scope.baseUrl, "secret", transport),
        p,
        "/tmp/unused-s13",
        io(`APPROVE ${p.id}`),
      ),
    ).rejects.toThrow("Stale");
    expect(methods.every((m) => m === "GET")).toBe(true);
  });
  it("rejects unsafe reweight and hash/expiry tampering", () => {
    const s = fixture();
    expect(() =>
      propose(
        s,
        { kind: "reweight", weights: { $control: 70, next: 30 } },
        "test",
        10,
      ),
    ).toThrow("bounded");
    expect(() =>
      propose(
        s,
        { kind: "reweight", weights: { $control: 40, next: 40 } },
        "test",
      ),
    ).toThrow("sum");
    expect(() =>
      propose(s, { kind: "hold", variant: "$control" }, "test"),
    ).toThrow("implicit");
    const p = propose(s, { kind: "hold", variant: "next" }, "test");
    p.expiresAt = "yesterday";
    expect(() => validate(p)).toThrow();
  });
  it("follows pagination and refuses a cross-origin next page before sending credentials", async () => {
    const urls: string[] = [];
    const transport: typeof fetch = async (input) => {
      urls.push(String(input));
      return new Response(
        JSON.stringify({
          results: [1],
          next: "https://attacker.example/?token=steal",
        }),
      );
    };
    await expect(
      new Admin("https://admin.example/api/v1", "secret", transport).list(
        "projects/",
      ),
    ).rejects.toThrow("Cross-origin");
    expect(urls).toHaveLength(1);
  });
  it("only changes the selected feature in an evaluated flag response", () => {
    const s = fixture(),
      flags = [
        {
          feature: { id: 3, name: s.feature.name },
          enabled: false,
          feature_state_value: "old-layout",
        },
        {
          feature: { id: 5, name: "unrelated" },
          enabled: true,
          feature_state_value: "unchanged",
        },
      ];
    const forced = forcedFlags(flags, s, s.variants[1]);
    expect(forced[0].feature_state_value).toBe("new-layout");
    expect(forced[1]).toEqual(flags[1]);
    expect(flags[0].enabled).toBe(false);
    expect(() => forcedFlags([], s, s.variants[0])).toThrow("match");
  });
});
describe("S12 contract consumer with an explicitly typed test double", () => {
  it("uses matching seeds/tasks, keeps errors out of completion, and emits breach/fallback honestly", async () => {
    const s = fixture(),
      dir = await mkdtemp(join(tmpdir(), "s13-unit-")),
      calls: Parameters<RunPanel>[0][] = [];
    const oldFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify([
          {
            feature: { id: 3, name: s.feature.name },
            enabled: true,
            feature_state_value: "old-layout",
          },
        ]),
      );
    const runPanel: RunPanel = async (input) => {
      calls.push(input);
      const candidate = calls.length % 2 === 0;
      const results: PersonaResult[] = PERSONAS.map((persona) => ({
        persona,
        variant: "baseline",
        completion: !candidate || !["blind", "keyboard"].includes(persona),
        steps: 2,
        timeMs: 10,
        failureReason: candidate ? "No operable control" : null,
        tracePath: "test-double-only",
        videoPath: null,
        screenshotPath: null,
        planner: "heuristic",
        ...(candidate && persona === "tremor"
          ? { error: "browser unavailable" }
          : {}),
      }));
      return {
        schemaVersion: 1,
        label: "SIMULATED",
        seed: input.seed!,
        task: input.task,
        startedAt: new Date().toISOString(),
        config: {} as PanelConfig,
        before: {
          variant: "baseline",
          headline: "Test double only",
          completed: results.filter((r) => r.completion).length,
          failed: results.filter((r) => !r.completion).length,
          results,
        },
        jsonPath: "test-double-only",
      };
    };
    try {
      const task = {
        description: "Finish task",
        success: { kind: "text" as const, includes: "Done" },
      };
      const input = {
        snapshot: s,
        url: "https://target.example",
        task,
        evaluationUrl: "https://evaluation.example/api/v1",
        config: config(),
        runPanel,
        panelRevision: "source-v1",
        outputDir: dir,
      };
      const r = await scan(input);
      expect(calls.map((c) => c.seed)).toEqual([1300, 1300]);
      expect(
        calls.every(
          (c) => c.task === task && typeof c.pageFactory === "function",
        ),
      ).toBe(true);
      expect(r.breaches.map((b) => b.need)).toEqual(["blind", "keyboard"]);
      expect(r.breaches.every((b) => b.fallback === "$control")).toBe(true);
      const tremor = r.cards.find((c) => c.need === "tremor")!;
      expect(tremor.variants.next).toMatchObject({
        n: 0,
        errors: 1,
        rate: null,
      });
      expect(
        r.cards.every((c) => c.decision.status === "not_enough_data"),
      ).toBe(true);
      const changed = await scan({ ...input, panelRevision: "source-v2" });
      expect(r.panelRevision).toBe("source-v1");
      expect(changed.panelRevision).toBe("source-v2");
      expect(calls[0].sampleScope).not.toBe(calls[2].sampleScope);
      expect(calls[1].sampleScope).not.toBe(calls[3].sampleScope);
    } finally {
      globalThis.fetch = oldFetch;
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("Panel source cohort identity", () => {
  it("separates uncommitted policy corrections even when config is unchanged", async () => {
    const dir = await mkdtemp(join(tmpdir(), "s13-source-"));
    try {
      const entry = join(dir, "index.ts");
      await writeFile(entry, 'export { policy } from "./policy.ts";');
      await writeFile(join(dir, "config.json"), '{"provider":"heuristic"}');
      await writeFile(join(dir, "policy.ts"), 'export const policy = "full OCR";');
      const before = await panelSourceRevision(entry);
      await writeFile(join(dir, "policy.ts"), 'export const policy = "bounded prompt";');
      expect(await panelSourceRevision(entry)).not.toBe(before);
      const after = await panelSourceRevision(entry);
      await writeFile(join(dir, "README.md"), "Documentation only");
      expect(await panelSourceRevision(entry)).toBe(after);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

function nativeDouble(
  s: Snapshot,
  failStep3 = false,
  concurrentDescription = false,
  associatedFeatures?: Array<{id:number;feature:number;environment:number}>,
) {
  const feature = structuredClone(s.feature),
    state = structuredClone(s.state),
    segments = new Map<number, any>(),
    writes: Array<{ method: string; path: string; body: any }> = [];
  let failed = false,
    readsAfterFailure = 0;
  const transport: typeof fetch = async (input, init) => {
    const u = new URL(String(input)),
      path = u.pathname,
      method = init?.method ?? "GET";
    let data: unknown = [];
    if (method === "GET") {
      if (failed) readsAfterFailure++;
      if (path.endsWith("/features/")) data = [feature];
      else if (path.includes("__future__")) data = state;
      else if (path.endsWith("/public-key/")) data = { project: 1, id: 1 };
      else if (path.endsWith("/features/3/")) data = feature;
      else if (path === "/api/v1/features/feature-segments/")
        data = state.segment_overrides.map((x) => ({
          id: 100 + x.segment.id,
          segment: x.segment.id,
          priority: x.priority,
          environment: 1,
        }));
      else if (path.endsWith("/associated-features/")) data = associatedFeatures ?? [{id: 1907712,feature: s.feature.id,environment:1}];
      else if (path.endsWith("/segments/91/")) data = {...segments.get(91),has_overrides: state.segment_overrides.some(x=>x.segment.id===91)};
    } else {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      writes.push({ method, path, body });
      if (
        method === "PATCH" &&
        path.endsWith("/features/3/") &&
        !path.includes("__future__")
      )
        feature.description = body.description;
      else if (method === "POST" && path.endsWith("/segments/")) {
        segments.set(91, body);
        data = { id: 91 };
      } else if (method === "PATCH" && path.includes("__future__")) {
        if (failStep3 && !failed) {
          failed = true;
          if (concurrentDescription)
            feature.description = "Edited concurrently by the site owner";
          return new Response("{}", { status: 400 });
        }
        if (body.environment_default)
          state.environment_default = body.environment_default;
        for (const change of body.segment_overrides ?? []) {
          const i = state.segment_overrides.findIndex(
            (x) => x.segment.id === change.segment.id,
          );
          if (i < 0) state.segment_overrides.push(change);
          else
            state.segment_overrides[i] = {
              ...state.segment_overrides[i],
              ...change,
            };
        }
      } else if (method === "POST" && path.endsWith("/update-priorities/")) {
        for (const row of body) {
          state.segment_overrides.find(
            (x) => 100 + x.segment.id === row.id,
          )!.priority = row.priority;
        }
      } else if (method === "DELETE" && path.includes("segment-overrides/91/"))
        state.segment_overrides = state.segment_overrides.filter(
          (x) => x.segment.id !== 91,
        );
      else if (method === "DELETE" && path.endsWith("/segments/91/"))
        segments.delete(91);
    }
    return new Response(JSON.stringify(data ?? null));
  };
  return {
    transport,
    feature,
    state,
    segments,
    writes,
    get readsAfterFailure() {
      return readsAfterFailure;
    },
  };
}
describe("Guardrail audited writes and candidate gates", () => {
  it("refuses an ungated increased candidate even with a bounded allocation", () => {
    const s = fixture();
    expect(() =>
      propose(
        s,
        { kind: "reweight", weights: { $control: 40, next: 60 } },
        "test",
        10,
      ),
    ).toThrow("axe gate");
    const gates = [
      {
        snapshotFingerprint: s.fingerprint,
        variant: "next",
        valueHash: digest("new-layout"),
        url: "https://target.example",
        checkedAt: new Date().toISOString(),
        passed: true,
        violations: [],
      },
    ];
    expect(
      propose(
        s,
        { kind: "reweight", weights: { $control: 40, next: 60 } },
        "test",
        10,
        gates,
      ).gates,
    ).toEqual(gates);
  });
  it("uses nonnegative unique priorities and preserves existing values on a need-specific insert", async () => {
    const s = fixture();
    s.state.segment_overrides = [
      {
        segment: { id: 8 },
        priority: 0,
        enabled: true,
        value: { type: "string", value: "owner-existing" },
        variants: [{ id: 4, weight: 23 }],
      },
    ];
    s.fingerprint = digest({
      scope: s.scope,
      feature: s.feature,
      state: s.state,
    });
    const native = nativeDouble(s),
      dir = await mkdtemp(join(tmpdir(), "s13-audit-"));
    try {
      const p = propose(
        s,
        { kind: "segment", need: "keyboard", variant: "$control" },
        "Measured failure",
      );
      await applyProposal(
        new Admin(s.scope.baseUrl, "secret", native.transport),
        p,
        join(dir, "audit.jsonl"),
        io("APPROVE " + p.id),
      );
      expect(native.writes).toHaveLength(4);
      expect(native.feature.description).toContain(
        "Original owner note\n[Lift Guardrail SIMULATED",
      );
      expect(native.state.environment_default).toEqual(
        s.state.environment_default,
      );
      expect(
        native.state.segment_overrides.find((x) => x.segment.id === 8),
      ).toEqual({ ...s.state.segment_overrides[0], priority: 1 });
      expect(
        native.state.segment_overrides.find((x) => x.segment.id === 91),
      ).toMatchObject({
        priority: 0,
        enabled: true,
        variants: [{ id: 4, weight: 0 }],
      });
      expect(native.segments.get(91).rules[0].conditions[0]).toEqual({
        operator: "EQUAL",
        property: "lift_need",
        value: "keyboard",
      });
      const { readFile } = await import("node:fs/promises");
      const log = await readFile(join(dir, "audit.jsonl"), "utf8");
      expect(log).toContain("applied");
      expect(log).not.toContain("secret");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("compensates a step-3 failure, removes its segment, restores its note and verifies a clean re-read", async () => {
    const s = fixture(),
      native = nativeDouble(s, true),
      dir = await mkdtemp(join(tmpdir(), "s13-partial-"));
    let output = "";
    try {
      const p = propose(
        s,
        { kind: "segment", need: "keyboard", variant: "$control" },
        "Measured failure",
      );
      await expect(
        applyProposal(
          new Admin(s.scope.baseUrl, "secret", native.transport),
          p,
          join(dir, "audit.jsonl"),
          {
            ...io("APPROVE " + p.id),
            write: (t) => {
              output += t;
            },
          },
        ),
      ).rejects.toThrow("compensated_verified");
      expect(native.segments.size).toBe(0);
      expect(native.feature.description).toBe(s.feature.description);
      expect(native.state).toEqual(s.state);
      expect(native.readsAfterFailure).toBeGreaterThan(5);
      expect(
        native.writes.some(
          (w) => w.method === "DELETE" && w.path.endsWith("/segments/91/"),
        ),
      ).toBe(true);
      expect(output).toContain("state now / manual undo");
      const { readFile } = await import("node:fs/promises");
      const log = await readFile(join(dir, "audit.jsonl"), "utf8");
      expect(log).toContain("compensated_verified");
      expect(log).toContain("description_restored");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("keeps a segment associated with another feature during compensation", async () => {
    const s=fixture(), native=nativeDouble(s,true,false,[{id:1907712,feature:s.feature.id,environment:1},{id:1907713,feature:99,environment:2}]);
    const dir=await mkdtemp(join(tmpdir(),"guardrail-foreign-use-"));
    try {
      const p=propose(s,{kind:"segment",need:"keyboard",variant:"$control"},"Measured failure");
      await expect(applyProposal(new Admin(s.scope.baseUrl,"secret",native.transport),p,join(dir,"audit.jsonl"),io("APPROVE "+p.id))).rejects.toThrow("manual_undo_required");
      expect(native.segments.size).toBe(1);
      expect(native.writes.some(w=>w.method==="DELETE"&&w.path.endsWith("/segments/91/"))).toBe(false);
    } finally { await rm(dir,{recursive:true,force:true}); }
  });
  it("prints exact state and conditional undo steps when concurrent edits make compensation unsafe", async () => {
    const s = fixture(),
      native = nativeDouble(s, true, true),
      dir = await mkdtemp(join(tmpdir(), "s13-concurrent-"));
    let output = "";
    try {
      const p = propose(
        s,
        { kind: "segment", need: "keyboard", variant: "$control" },
        "Measured failure",
      );
      await expect(
        applyProposal(
          new Admin(s.scope.baseUrl, "secret", native.transport),
          p,
          join(dir, "audit.jsonl"),
          {
            ...io("APPROVE " + p.id),
            write: (t) => {
              output += t;
            },
          },
        ),
      ).rejects.toThrow("manual_undo_required");
      expect(native.feature.description).toBe(
        "Edited concurrently by the site owner",
      );
      expect(native.segments.size).toBe(1);
      expect(output).toContain("/segments/91/");
      expect(output).toContain("Edited concurrently");
      expect(output).toContain("manualUndo");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

function measuredResult(
  start: number,
  n: number,
  complete = true,
): PersonaResult {
  const samples = Array.from({ length: n }, (_, i) => ({
    seed: start + i,
    sampleId: "seed-" + (start + i),
    completion: true,
    steps: 1,
    timeMs: 1,
    failureReason: null,
    tracePath: "test-only",
  }));
  return {
    persona: "tremor",
    variant: "baseline",
    completion: false,
    steps: 1,
    timeMs: 1,
    failureReason: "Representative only",
    tracePath: "test-only",
    videoPath: null,
    screenshotPath: null,
    planner: "heuristic",
    rates: {
      completed: n,
      total: n,
      scheduled: complete ? n : n + 1,
      excluded: 0,
      complete,
      completionRate: 1,
      ci95: [0, 1],
      method: "wilson-95",
      scope: "cohort",
      samples,
      seeds: samples.map((s) => s.seed),
    },
  };
}
describe("S12 seeded rates consumer", () => {
  it("uses measured rates instead of representative completion and deduplicates overlapping sample IDs", () => {
    const c = counts(0, 0),
      l = ledger(),
      policy = { provider: "heuristic", model: "test" } as PanelConfig;
    addMeasurement(c, measuredResult(1, 20), l, "cohort", policy);
    addMeasurement(c, measuredResult(11, 20), l, "cohort", policy);
    expect(c).toMatchObject({ successes: 30, n: 30, errors: 0 });
    expect(c.sampling?.duplicatesExcluded).toBe(10);
    expect(c.sampling?.ci95[0]).toBeGreaterThan(0.88);
    expect(c.sampling?.ci95[1]).toBeCloseTo(1, 12);
  });
  it("excludes infrastructure samples and refuses incomplete rates for winner decisions", () => {
    const c = counts(0, 0),
      l = ledger(),
      r = measuredResult(1, 20);
    r.rates!.samples[0].error = "Browser failed";
    r.rates!.total = 19;
    r.rates!.completed = 19;
    r.rates!.excluded = 1;
    r.rates!.complete = false;
    addMeasurement(c, r, l, "cohort", {} as PanelConfig);
    expect(c).toMatchObject({
      successes: 19,
      n: 19,
      errors: 1,
      incomplete: true,
    });
    expect(
      score(
        "tremor",
        { a: c, b: counts(0, 20) },
        config({ minWinnerSamples: 1 }),
      ).decision.status,
    ).toBe("not_enough_data");
  });
  it("never pools a changed policy/revision cohort silently", () => {
    const c = counts(0, 0),
      l = ledger();
    addMeasurement(c, measuredResult(1, 20), l, "cohort", {
      provider: "heuristic",
    } as PanelConfig);
    addMeasurement(c, measuredResult(21, 20), l, "cohort", {
      provider: "ollama",
    } as PanelConfig);
    expect(c.n).toBe(20);
    expect(c.incomplete).toBe(true);
  });
  it("keeps overall equal-weighted across needs even when motor has many seeds", () => {
    const c = config(),
      cards = [
        score("blind", { a: counts(0, 1), b: counts(1, 1) }, c),
        score("keyboard", { a: counts(0, 1), b: counts(1, 1) }, c),
        score("tremor", { a: counts(200, 200), b: counts(0, 200) }, c),
        score("low-vision", { a: counts(0, 1), b: counts(1, 1) }, c),
        score("cognitive", { a: counts(0, 1), b: counts(1, 1) }, c),
      ];
    const o = overallScore(cards, c);
    expect(o.variants.a.rate).toBe(0.2);
    expect(o.variants.b.rate).toBe(0.8);
    expect(o.decision.status).toBe("not_enough_data");
  });
  it("preserves hash identity through a JSON round trip with optional absent allocation", () => {
    const p = propose(
      fixture(),
      { kind: "hold", variant: "next", experiment: undefined },
      "test",
    );
    expect(() => validate(JSON.parse(JSON.stringify(p)))).not.toThrow();
  });
});
describe("Native experiment allocation target", () => {
  for (const failAfterWrite of [false, true])
    it(
      failAfterWrite
        ? "compensates an ambiguous native rollout response through the native rollout API"
        : "bounds movement against actual experiment weights and preserves its audience/default/priority",
      async () => {
        const s = fixture();
        s.state.segment_overrides = [
          {
            segment: { id: 8 },
            priority: 1,
            enabled: true,
            value: { type: "string", value: "old-layout" },
            variants: [{ id: 4, weight: 0 }],
          },
        ];
        s.experiments = [{ id: 14, status: "created", feature: { id: 3 } }];
        s.fingerprint = digest({
          scope: s.scope,
          feature: s.feature,
          state: s.state,
        });
        const target = {
          id: 14,
          segmentId: 8,
          status: "created",
          rollout: {
            enabled: true,
            rollout_percentage: 100,
            feature_state_value: { type: "string", value: "old-layout" },
            multivariate_feature_state_values: [
              { multivariate_feature_option: 4, percentage_allocation: 0 },
            ],
            audience: { match: "any", segments: [] },
          },
        };
        s.experimentContext = {
          id: target.id,
          status: target.status,
          rollout: target.rollout,
        };
        s.controlEnabled = target.rollout.enabled;
        s.variants = allocationVariants(s, target);
        s.fingerprint = digest({
          scope: s.scope,
          feature: s.feature,
          state: s.state,
          experimentContext: s.experimentContext,
        });
        const f = structuredClone(s.feature),
          state = structuredClone(s.state),
          live = structuredClone(target);
        let failed = false;
        const rollouts: any[] = [];
        const transport: typeof fetch = async (input, init) => {
          const path = new URL(String(input)).pathname,
            method = init?.method ?? "GET";
          let data: unknown = [];
          if (method === "GET") {
            if (path.endsWith("/features/")) data = [f];
            else if (path.includes("__future__")) data = state;
            else if (path.endsWith("/public-key/"))
              data = { id: 1, project: 1 };
            else if (path.endsWith("/features/3/")) data = f;
            else if (path.endsWith("/experiments/14/"))
              data = {
                ...live,
                feature: { id: 3 },
                experiment_rollout: live.rollout,
              };
            else if (path.endsWith("/experiments/")) data = s.experiments;
            else if (path.endsWith("/feature-segments/"))
              data = [
                {
                  id: 88,
                  segment: 8,
                  environment: 1,
                  is_system_segment: true,
                  segment_managed_by: "experiment",
                },
              ];
          } else {
            const body = JSON.parse(String(init?.body));
            if (path.endsWith("/rollout/")) {
              rollouts.push(body);
              live.rollout = { ...live.rollout, ...body };
              state.segment_overrides[0].variants =
                body.multivariate_feature_state_values.map((v: any) => ({
                  id: v.multivariate_feature_option,
                  weight: v.percentage_allocation,
                }));
              if (failAfterWrite && !failed) {
                failed = true;
                return new Response("{}", { status: 500 });
              }
            } else if (path.endsWith("/features/3/"))
              f.description = body.description;
            else throw new Error("Unexpected write");
          }
          return new Response(JSON.stringify(data));
        };
        const dir = await mkdtemp(join(tmpdir(), "s13-native-"));
        try {
          expect(
            allocationVariants(s, target).find((v) => v.key === "next")?.weight,
          ).toBe(0);
          const gates = [
            {
              snapshotFingerprint: s.fingerprint,
              variant: "next",
              valueHash: digest("new-layout"),
              url: "https://target.example",
              checkedAt: new Date().toISOString(),
              passed: true,
              violations: [],
            },
          ];
          const p = propose(
            s,
            {
              kind: "reweight",
              experiment: target,
              weights: { $control: 90, next: 10 },
            },
            "native Thompson step",
            10,
            gates,
          );
          const work = applyProposal(
            new Admin(s.scope.baseUrl, "secret", transport),
            p,
            join(dir, "audit.jsonl"),
            io("APPROVE " + p.id),
          );
          if (failAfterWrite) {
            await expect(work).rejects.toThrow("compensated_verified");
            expect(state).toEqual(s.state);
            expect(f.description).toBe(s.feature.description);
            expect(rollouts).toHaveLength(2);
          } else {
            await work;
            expect(state.environment_default).toEqual(
              s.state.environment_default,
            );
            expect(state.segment_overrides[0].priority).toBe(1);
            expect(state.segment_overrides[0].variants[0].weight).toBe(10);
            expect(live.rollout.audience).toEqual(target.rollout.audience);
            expect(rollouts).toHaveLength(1);
          }
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      },
    );
});

describe("Unfinished structural search is unknown", () => {
  it("never turns a search/step budget exhaustion into a measured lockout", () => {
    const c = counts(0, 0),
      r = measuredResult(1, 1);
    delete r.rates;
    r.failureReason = "Step budget exhausted";
    addMeasurement(c, r, ledger(), "cohort", {} as PanelConfig);
    expect(c).toMatchObject({
      n: 0,
      successes: 0,
      unknown: 1,
      incomplete: true,
    });
    expect(
      score(
        "keyboard",
        { a: c, b: counts(1, 1) },
        config({ minWinnerSamples: 1 }),
      ).decision.status,
    ).toBe("not_enough_data");
  });
  it("excludes unknown seeded search outcomes even if an older rates aggregate counted them", () => {
    const c = counts(0, 0),
      r = measuredResult(1, 2);
    r.rates!.samples[1].completion = false;
    r.rates!.samples[1].failureReason = "Search budget exhausted";
    r.rates!.completed = 1;
    r.rates!.completionRate = 0.5;
    addMeasurement(c, r, ledger(), "cohort", {} as PanelConfig);
    expect(c).toMatchObject({
      n: 1,
      successes: 1,
      unknown: 1,
      incomplete: true,
    });
  });
});

describe("Deterministic route feasibility is one observation", () => {
  it("does not turn repeated deterministic runs into independent statistical traffic", () => {
    const c = counts(0, 0),
      seen = ledger(),
      r = measuredResult(1, 1);
    delete r.rates;
    r.completion = true;
    r.failureReason = null;
    for (let i = 0; i < 20; i++)
      addMeasurement(c, r, seen, "cohort", {} as PanelConfig);
    expect(c).toMatchObject({ n: 1, successes: 1, replaysExcluded: 19 });
    expect(
      score("keyboard", { a: c, b: counts(0, 1) }, config()).decision.status,
    ).toBe("not_enough_data");
  });
});

describe("Nullable multivariate control", () => {
  it("forces a null control through the evaluation response without inventing a string value", () => {
    const s = fixture();
    s.variants[0].value = null;
    const flags = [
      {
        feature: { id: 3, name: s.feature.name },
        enabled: true,
        feature_state_value: "unexpected",
      },
    ];
    expect(forcedFlags(flags, s, s.variants[0])[0].feature_state_value).toBe(
      null,
    );
  });
});

describe("The native experiment control can differ from the environment default", () => {
  it("measures and serves the actual experiment control value and enabled state", async () => {
    const s = fixture(),
      rollout = {
        enabled: false,
        rollout_percentage: 100,
        feature_state_value: { type: "string", value: "native-control" },
        multivariate_feature_state_values: [
          { multivariate_feature_option: 4, percentage_allocation: 20 },
        ],
        audience: { match: "any", segments: [] },
      };
    const transport: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      const data = path.endsWith("/features/")
        ? [s.feature]
        : path.includes("__future__")
          ? s.state
          : path.endsWith("/public-key/")
            ? { id: 1, project: 1 }
            : path.endsWith("/experiments/14/")
              ? {
                  id: 14,
                  feature: { id: 3 },
                  status: "created",
                  experiment_rollout: rollout,
                }
              : path.endsWith("/experiments/")
                ? [{ id: 14, feature: { id: 3 }, status: "created" }]
                : [];
      return new Response(JSON.stringify(data));
    };
    const actual = await snapshot(
      new Admin(s.scope.baseUrl, "secret", transport),
      s.scope,
    );
    expect(actual.variants[0]).toMatchObject({
      value: "native-control",
      weight: 80,
    });
    expect(actual.controlEnabled).toBe(false);
    const flags = forcedFlags(
      [
        {
          feature: { id: 3, name: s.feature.name },
          enabled: true,
          feature_state_value: "old-layout",
        },
      ],
      actual,
      actual.variants[0],
    );
    expect(flags[0]).toMatchObject({
      enabled: false,
      feature_state_value: "native-control",
    });
    const p = propose(
      actual,
      { kind: "segment", need: "keyboard", variant: "$control" },
      "Measured fallback",
    );
    expect(
      expectedSegmentState(p, 91).segment_overrides.find(
        (o) => o.segment.id === 91,
      ),
    ).toMatchObject({
      enabled: false,
      value: { type: "string", value: "native-control" },
    });
  });
});

it("refuses an allocation write when experiment metadata is unavailable and overrides may supersede the default", async () => {
  const s = fixture();
  s.state.segment_overrides = [
    {
      segment: { id: 8 },
      priority: 0,
      enabled: true,
      value: { type: "string", value: "old-layout" },
      variants: [{ id: 4, weight: 50 }],
    },
  ];
  s.experimentsAvailable = false;
  s.fingerprint = digest({
    scope: s.scope,
    feature: s.feature,
    state: s.state,
  });
  const methods: string[] = [];
  const transport: typeof fetch = async (input, init) => {
    methods.push(init?.method ?? "GET");
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/experiments/"))
      return new Response("{}", { status: 403 });
    return new Response(
      JSON.stringify(
        path.endsWith("/features/")
          ? [s.feature]
          : path.includes("__future__")
            ? s.state
            : { id: 1, project: 1 },
      ),
    );
  };
  const p = propose(s, { kind: "hold", variant: "next" }, "Measured lockout");
  await expect(
    applyProposal(
      new Admin(s.scope.baseUrl, "secret", transport),
      p,
      "/tmp/unused-s13",
      io("APPROVE " + p.id),
    ),
  ).rejects.toThrow("explicit bound experiment");
  expect(methods.every((m) => m === "GET")).toBe(true);
});
