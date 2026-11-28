import {
  Flagsmith,
  Flag,
  Flags,
  ExperimentMetadata,
  FLAG_EXPOSURE_EVENT,
} from "@flagsmith/nodejs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseEvolutionConfig,
  DEFAULT_EVOLUTION_CONFIG as defaults,
} from "../../orchestrator/src/evolution/config.ts";
import {
  crossParents,
  generatePopulation,
  parsePopulation,
} from "../../orchestrator/src/evolution/mutator.ts";
import {
  addedGateIssues,
  type GateMeasurement,
} from "../../orchestrator/src/evolution/gate.ts";
import {
  sampleFloorMet,
  selectGeneration,
} from "../../orchestrator/src/evolution/selection.ts";
import { EventLog } from "../../orchestrator/src/log.ts";
import { waitForResults } from "../../orchestrator/src/flagsmith/results.ts";
import { startExperiment } from "../../orchestrator/src/agents/flag.ts";
import { FlagsmithHttp } from "../../orchestrator/src/flagsmith/http.ts";
import { testOrchOptions } from "./orch-opts.ts";
import type { PatchSpec } from "../../shared/patch-spec.ts";

const a: PatchSpec = {
  id: "a",
  version: 0,
  ops: [
    {
      op: "setAttribute",
      selector: "#name",
      name: "aria-label",
      value: "Name",
    },
  ],
};
const b: PatchSpec = {
  id: "b",
  version: 0,
  ops: [
    { op: "setAttribute", selector: "#buy", name: "aria-label", value: "Buy" },
  ],
};
const result = (n = 100) => ({
  results: {
    payload: {
      metrics: [
        {
          variants: {
            control: { n, sum: 50 },
            a: { n, sum: 80 },
            b: { n, sum: 30 },
          },
          inference: {
            control: { chance_to_win: 0, ci_low: 0, ci_high: 0, lift: 0 },
            a: { chance_to_win: 0.99, ci_low: 0.1, ci_high: 0.7, lift: 0.6 },
            b: { chance_to_win: 0.01, ci_low: -0.7, ci_high: -0.1, lift: -0.4 },
          },
        },
      ],
    },
  },
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
describe("evolution controls", () => {
  it("rejects unsafe floors, unknown knobs, malformed populations and persona weights", () => {
    expect(() => parseEvolutionConfig({ gate: { minTargetSize: 1 } })).toThrow(
      /floors/,
    );
    expect(() => parseEvolutionConfig({ threshold: 0.8 })).toThrow();
    expect(() => parseEvolutionConfig({ personaMix: { mouse: 1 } })).toThrow(
      /sum/,
    );
    expect(() => parseEvolutionConfig({ population: 1.5 })).toThrow();
    expect(() => parseEvolutionConfig({ hiddenShortcut: true })).toThrow(
      /Unknown/,
    );
    expect(() =>
      parsePopulation(
        JSON.stringify({ variants: [{ spec: a }, { spec: a }] }),
        1,
        2,
      ),
    ).toThrow(/duplicate/);
    expect(() =>
      parsePopulation(
        JSON.stringify({
          variants: [
            { spec: { ...a, ops: [{ op: "script", code: "alert(1)" }] } },
          ],
        }),
        1,
        1,
      ),
    ).toThrow(/Invalid/);
  });
  it("emits runtime wire specs without the parser's derived CSS and accepts its own cache", () => {
    const draft = {
      variants: [
        {
          title: "Focus",
          spec: {
            id: "focus",
            version: 0,
            ops: [
              {
                op: "injectCSS",
                id: "focus-style",
                rules: [
                  {
                    selector: { id: "buy", state: "focus-visible" },
                    declarations: [
                      { property: "outline-style", value: "solid" },
                      { property: "outline-width", value: "3px" },
                      { property: "outline-offset", value: "2px" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    };
    const first = parsePopulation(JSON.stringify(draft), 1, 1);
    expect(first[0].spec.ops[0]).not.toHaveProperty("css");
    expect(first[0].title).toContain("bounded");
    expect(
      parsePopulation(JSON.stringify({ variants: first }), 1, 1)[0].spec,
    ).toEqual(first[0].spec);
  });
  it("crosses actual parent operations reproducibly and records both parent IDs", () => {
    const child = crossParents([a, b], "g2-v1", () => 0, {
      ...defaults,
      crossoverRate: 1,
      mutationRate: 1,
    });
    expect(child.spec.ops).toEqual([...a.ops, ...b.ops]);
    expect(child.lineage).toEqual({
      parents: ["a", "b"],
      crossover: true,
      mutated: true,
    });
    const cloned = crossParents([a, b], "g2-v2", () => 0.5, {
      ...defaults,
      crossoverRate: 0,
      mutationRate: 0,
    });
    expect(cloned.spec.ops).toEqual(a.ops);
    expect(cloned.lineage.parents).toEqual(["a"]);
  });
  it("uses Gemini completion data and validated cache, not template-labelled-as-LLM", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-evo-test-"));
    vi.stubEnv("LIFT_ORCH_STATE_DIR", dir);
    const counters = { llmCalls: 0, cacheHits: 0 };
    const complete = vi.fn(async () =>
      JSON.stringify({
        variants: [
          { title: "A", spec: a },
          { title: "B", spec: b },
        ],
      }),
    );
    try {
      const first = await generatePopulation({
        config: { ...defaults, population: 2, cacheDir: dir },
        nodes: [],
        generation: 1,
        parents: [],
        counters,
        log: new EventLog(false),
        complete,
      });
      expect(first.map((p) => p.lineage.source)).toEqual(["gemini", "gemini"]);
      expect(first[0].spec.ops).toEqual(a.ops);
      const second = await generatePopulation({
        config: { ...defaults, population: 2, cacheDir: dir },
        nodes: [],
        generation: 1,
        parents: [],
        counters,
        log: new EventLog(false),
        complete,
      });
      expect(second[0].lineage.source).toBe("gemini-cache");
      expect(complete).toHaveBeenCalledTimes(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("catches a new failing node even if another violation disappears", () => {
    const axe = {
      url: "x",
      violationCount: 1,
      nodeCount: 1,
      ruleIds: ["label"],
      violations: [
        {
          id: "label",
          impact: "serious",
          nodes: 1,
          targets: [["#a"]],
          help: "label",
        },
      ],
    };
    const before: GateMeasurement = {
      axe,
      issues: ["target-size:#buy"],
      keyboardCompleted: true,
    };
    const after: GateMeasurement = {
      axe: {
        ...axe,
        violations: [{ ...axe.violations[0], targets: [["#b"]] }],
      },
      issues: [],
      keyboardCompleted: false,
    };
    expect(addedGateIssues(before, after)).toEqual([
      "axe:label:#b",
      "keyboard-task:regressed",
    ]);
  });
  it("ranks real inference, kills by CI and retains champion for incomplete or inconclusive data", () => {
    const selection = selectGeneration(result(), defaults, [a, b], null);
    expect(selection.champion).toEqual(a);
    expect(selection.parents.map((p) => p.id)).toEqual([
      "a",
      "original-control",
    ]);
    expect(selection.killed).toEqual(["b"]);
    expect(sampleFloorMet(result(49), defaults, ["control", "a", "b"])).toBe(
      false,
    );
    const small = selectGeneration(result(49), defaults, [a, b], a);
    expect(small.champion).toEqual(a);
    expect(small.parents).toEqual([]);
    const inconclusive = result();
    inconclusive.results.payload.metrics[0].inference.a.chance_to_win = 0.8;
    expect(
      selectGeneration(inconclusive, defaults, [a, b], null).champion,
    ).toBe(null);
    const noControlInference = result();
    delete (
      noControlInference.results.payload.metrics[0].inference as {
        control?: unknown;
      }
    ).control;
    expect(
      sampleFloorMet(noControlInference, defaults, ["control", "a", "b"]),
    ).toBe(true);
    expect(
      selectGeneration(noControlInference, defaults, [a, b], null).champion,
    ).toEqual(a);
    const missingCI = result();
    delete (
      missingCI.results.payload.metrics[0].inference.a as { ci_low?: number }
    ).ci_low;
    expect(
      selectGeneration(missingCI, defaults, [a, b], null).recommendation.kind,
    ).toBe("keep_collecting");
  });
  it("never returns below-minimum data when the results deadline expires", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response(JSON.stringify(result(50)), { status: 200 }),
      ),
    );
    vi.stubEnv("LIFT_ORCH_RESULTS_INITIAL_MS", "0");
    const pending = waitForResults(
      testOrchOptions({ adminToken: "test", environmentKey: "test" }),
      1,
      1000,
      async (ms) => {
        await vi.advanceTimersByTimeAsync(ms);
      },
      500,
    );
    expect(await pending).toBe(null);
  });
  it("uses the SDK's reserved control variant and experiment metadata, never a JSON flag value", async () => {
    const bodies: Array<{
      events: Array<{
        event: string;
        value: string;
        metadata: { experiment_id: number };
      }>;
    }> = [];
    const sdk = new Flagsmith({
      environmentKey: "test-client",
      enableEvents: true,
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response("{}", { status: 200 });
      },
      eventProcessorConfig: { eventsApiUrl: "http://events.invalid/" },
    });
    const rawValue = JSON.stringify({ layout: "original", ops: [] });
    vi.spyOn(sdk, "getIdentityFlags").mockResolvedValue(
      new Flags({
        flags: {
          checkout: new Flag({
            value: rawValue,
            enabled: true,
            featureId: 7,
            featureName: "checkout",
            variant: "control",
            experiment: new ExperimentMetadata({
              id: 321,
              name: "real contract",
              inExperiment: true,
            }),
          }),
        },
      }),
    );
    try {
      await sdk.getExperimentFlag("checkout", "visitor-1");
      await sdk.flushEvents();
      const exposure = bodies
        .flatMap((b) => b.events)
        .find((e) => e.event === FLAG_EXPOSURE_EVENT);
      expect(exposure?.value).toBe("control");
      expect(exposure?.value).not.toBe(rawValue);
      expect(exposure?.metadata.experiment_id).toBe(321);
    } finally {
      await sdk.close(1000);
    }
  });
  it("rejects JSON-keyed or missing reserved control groups instead of relaxing baseline floors", () => {
    const miskeyed = result();
    const variants = miskeyed.results.payload.metrics[0].variants as Record<
      string,
      { n: number; sum: number }
    >;
    variants[JSON.stringify({ layout: "original" })] = variants.control;
    delete variants.control;
    expect(sampleFloorMet(miskeyed, defaults, ["control", "a", "b"])).toBe(
      false,
    );
    expect(
      selectGeneration(miskeyed, defaults, [a, b], null).recommendation.kind,
    ).toBe("keep_collecting");
  });
  it("does not restart completed Flagsmith experiments", async () => {
    const http = new FlagsmithHttp({
      baseUrl: "http://localhost",
      token: "test",
      fetch: vi.fn(),
    });
    await expect(
      startExperiment(http, "test", {
        id: 1,
        name: "done",
        status: "completed",
      }),
    ).rejects.toThrow(/cannot restart/);
  });
});
