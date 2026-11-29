import { describe, it, expect, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { random, jitter, panelConfig } from "../../panel/config.ts";
import { heuristic, validAction, plan } from "../../panel/planner.ts";
import { panelParents } from "../../panel/fitness.ts";
import type { Observation } from "../../panel/observe.ts";
import type { PanelFitnessResult } from "../../panel/fitness.ts";
const ax: Observation = {
  kind: "accessibility",
  items: [
    { role: "button", name: "Continue", states: {} },
    { role: "button", name: "Disabled", states: { disabled: true } },
  ],
};
describe("persona action boundary", () => {
  it("blind cannot click pixels, scroll by pixels, activate invented or disabled names", () => {
    for (const a of [
      { type: "click", x: 2, y: 3 },
      { type: "scroll", direction: "down" },
      { type: "activate", role: "button", name: "Secret" },
      { type: "activate", role: "button", name: "Disabled" },
      { type: "activate", role: "button", name: "" },
    ])
      expect(validAction(a, "blind", ax)).toBe(false);
    expect(
      validAction(
        { type: "activate", role: "button", name: "Continue" },
        "blind",
        ax,
      ),
    ).toBe(true);
  });
  it("keyboard only has the specified keys and stop", () => {
    for (const a of [
      { type: "type", text: "abc" },
      { type: "click", x: 2, y: 3 },
      { type: "activate", role: "button", name: "Continue" },
      { type: "key", key: "Control+L" },
      { type: "wait" },
    ])
      expect(validAction(a, "keyboard", ax)).toBe(false);
    expect(validAction({ type: "key", key: "Shift+Tab" }, "keyboard", ax)).toBe(
      true,
    );
  });
  it("sighted persona cannot use AX activation or out-of-viewport coordinates", () => {
    const o: Observation = {
      kind: "screenshot-ocr",
      width: 1024,
      height: 768,
      words: [{ text: "Visible", x: 110, y: 10, width: 40, height: 40 }],
    };
    for (const a of [
      { type: "activate", role: "button", name: "Continue" },
      { type: "click", x: NaN, y: 2 },
      { type: "click", x: 1024, y: 2 },
      { type: "click", x: -1, y: 2 },
    ])
      expect(validAction(a, "low-vision", o)).toBe(false);
    expect(validAction({ type: "click", x: 123, y: 22 }, "low-vision", o)).toBe(
      true,
    );
  });
  it("a model cannot assert success or navigate directly", () => {
    for (const a of [
      { type: "success" },
      { type: "goto", url: "https://example.org" },
      { type: "evaluate", script: "document.body.innerText" },
    ])
      expect(validAction(a, "blind", ax)).toBe(false);
  });
});
describe("seed and budgets", () => {
  it("jitter reproduces exactly and stays within the configured disk", () => {
    const a = random(37),
      b = random(37);
    for (let i = 0; i < 100; i++) {
      const x = jitter(a, 25),
        y = jitter(b, 25);
      expect(x).toEqual(y);
      expect(Math.hypot(x.dx, x.dy)).toBeLessThanOrEqual(25);
    }
  });
  it("rejects invalid budgets and reducing low vision below 400%", () => {
    expect(() => panelConfig({ zoom: 2 })).toThrow();
    expect(() => panelConfig({ jitterRadius: -1 })).toThrow();
    expect(() => panelConfig({ maxTimeMs: 0 })).toThrow();
  });
  it("fallback uses only the supplied observation, never invisible controls", () => {
    expect(heuristic("blind", "Open checkout", ax, []).type).toBe("stop");
    expect(
      heuristic("keyboard", "Continue", { kind: "focus", items: [] }, []),
    ).toEqual({ type: "key", key: "Tab" });
  });
});
it("optional simulated fitness ranks parents, including when no statistical parents exist", () => {
  const fitness: PanelFitnessResult[] = [
    {
      label: "SIMULATED",
      specId: "b",
      score: 1,
      perPersona: { blind: 1 },
      reportPath: "/tmp/b",
    },
  ];
  expect(
    panelParents([{ id: "a" }], [{ id: "a" }, { id: "b" }], fitness).map(
      (p) => p.id,
    ),
  ).toEqual(["b", "a"]);
});

it("closed schema rejects extra fields even on an otherwise valid action", () => {
  expect(
    validAction(
      { type: "key", key: "Tab", script: "alert(1)" },
      "keyboard",
      ax,
    ),
  ).toBe(false);
});

it("caches validated LLM calls and rejects malformed actions without retrying", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "lift-panel-cache-"));
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          response: JSON.stringify({ type: "key", key: "Tab" }),
        }),
        { status: 200 },
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const input = {
    persona: "keyboard" as const,
    task: "Open Continue",
    observation: { kind: "focus" as const, items: [] },
    history: [],
    config: panelConfig({ cacheDir }),
    seed: 12,
    remainingMs: 5000,
  };
  try {
    const first = await plan(input),
      second = await plan(input);
    expect(first.source).toBe("llm");
    expect(second.cacheHit).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            response: JSON.stringify({ type: "click", x: 3, y: 4 }),
          }),
          { status: 200 },
        ),
    );
    const invalid = await plan({ ...input, seed: 13 });
    expect(invalid.source).toBe("heuristic");
    expect(invalid.reason).toMatch(/rejected/);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const cached = await plan({ ...input, seed: 13 });
    expect(cached.cacheHit).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
it("hill-climbing cannot remove tremor or expand cognitive beyond normal budgets", () => {
  expect(() => panelConfig({ jitterRadius: 0 })).toThrow();
  expect(() =>
    panelConfig({
      cognitive: {
        maxSteps: 100,
        maxTimeMs: 60000,
        maxTokens: 9000,
        distractionCost: 2,
      },
    }),
  ).toThrow();
});
it("sighted fallback prefers visible inverted button text over a matching banner", () => {
  const action = heuristic(
    "cognitive",
    "Complete checkout",
    {
      kind: "screenshot-ocr",
      width: 1024,
      height: 768,
      words: [
        {
          text: "SIMULATED checkout",
          x: 0,
          y: 0,
          width: 500,
          height: 40,
          surface: "plain",
        },
        {
          text: "Complete checkout",
          x: 30,
          y: 200,
          width: 150,
          height: 25,
          surface: "inverted",
        },
      ],
    },
    [],
  );
  expect(action).toEqual({ type: "click", x: 105, y: 213 });
});
it("keyboard fallback never activates a document title containing the task", () => {
  expect(
    heuristic(
      "keyboard",
      "Continue",
      {
        kind: "focus",
        items: [
          {
            role: "RootWebArea",
            name: "Continue page",
            states: { focused: true },
          },
        ],
      },
      [],
    ),
  ).toEqual({ type: "key", key: "Tab" });
});

it("Wilson interval exposes uncertainty and validates counts", async () => {
  const { wilson95 } = await import("../../panel/stats.ts");
  const [low, high] = wilson95(20, 20);
  expect(low).toBeCloseTo(0.8389, 3);
  expect(high).toBeCloseTo(1, 8);
  expect(wilson95(0, 0)).toEqual([0, 1]);
  expect(() => wilson95(21, 20)).toThrow();
});
it("low-vision planner cannot click an unperceived low-contrast target", () => {
  expect(
    validAction({ type: "click", x: 300, y: 300 }, "low-vision", {
      kind: "screenshot-ocr",
      width: 1024,
      height: 768,
      words: [{ text: "Heading", x: 0, y: 0, width: 100, height: 30 }],
    }),
  ).toBe(false);
});
it("blind default activation cannot bypass a missing name using Enter or Space", () => {
  expect(validAction({ type: "key", key: "Enter" }, "blind", ax)).toBe(false);
  expect(validAction({ type: "key", key: "Space" }, "blind", ax)).toBe(false);
});
it("overlapping rollout IDs survive batch size, cache path, and JSON property order changes", async () => {
  const { sampleIdentity } = await import("../../panel/stats.ts");
  const c = panelConfig(),
    task = {
      description: "Continue",
      success: { kind: "url" as const, includes: "/done" },
    };
  const id = sampleIdentity("site:variant:revision", task, c, 18);
  expect(
    sampleIdentity(
      "site:variant:revision",
      task,
      {
        ...c,
        cacheDir: "/tmp/elsewhere",
        stochasticRollouts: 40,
        stochasticTimeBudgetMs: 300000,
      },
      18,
    ),
  ).toBe(id);
  expect(sampleIdentity("site:variant:revision", task, c, 19)).not.toBe(id);
  expect(sampleIdentity("site:variant:new-revision", task, c, 18)).not.toBe(id);
});
it("low vision cannot bypass unread text with Tab then Enter", () => {
  const observation: Observation = {
    kind: "screenshot-ocr",
    width: 1024,
    height: 768,
    words: [],
  };
  expect(
    validAction({ type: "key", key: "Enter" }, "low-vision", observation, [
      { type: "key", key: "Tab" },
    ]),
  ).toBe(false);
});

it("systematic candidates preserve keyboard focus boundary and blind name boundary", async () => {
  const { candidates } = await import("../../panel/search.ts");
  const root = candidates(
    "keyboard",
    "Checkout",
    {
      kind: "focus",
      items: [
        { role: "RootWebArea", name: "Checkout", states: { focused: true } },
      ],
    },
    [],
  );
  expect(root.map((c) => c.action)).toEqual([
    { type: "key", key: "Tab" },
    { type: "key", key: "Shift+Tab" },
  ]);
  expect(
    candidates(
      "blind",
      "Continue",
      {
        kind: "accessibility",
        items: [{ role: "button", name: "", states: {} }],
      },
      [],
    ),
  ).toEqual([]);
});
it("planner preference cannot remove other candidates from systematic search", async () => {
  const { candidates, matchCandidate } = await import("../../panel/search.ts");
  const choices = candidates(
    "blind",
    "Continue",
    {
      kind: "accessibility",
      items: [
        { role: "link", name: "Home", states: {} },
        { role: "button", name: "Continue", states: {} },
      ],
    },
    [],
  );
  expect(choices).toHaveLength(2);
  expect(matchCandidate({ type: "stop", reason: "guess" }, choices)).toBe(-1);
  expect(choices[0].action).toEqual({
    type: "activate",
    role: "button",
    name: "Continue",
  });
});
