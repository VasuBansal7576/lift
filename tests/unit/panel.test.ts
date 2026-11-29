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
it("ranker bounds large perceptions to4K-context input and accepts only offered IDs", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "lift-rank-cache-"));
  let prompt = "";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      prompt = JSON.parse(String(init.body)).prompt;
      return new Response(
        JSON.stringify({ response: JSON.stringify({ order: [2, 0] }) }),
        { status: 200 },
      );
    }),
  );
  const choices = Array.from({ length: 160 }, (_, i) => ({
    action: { type: "click" as const, x: 20 + i, y: 30 },
    label: "A long but visible label ".repeat(8) + i,
  }));
  try {
    const ranked = await plan({
      persona: "cognitive",
      task: "Continue",
      observation: {
        kind: "screenshot-ocr",
        width: 1024,
        height: 768,
        words: Array.from({ length: 160 }, () => ({
          text: "Lots of actual visible content ".repeat(20),
          x: 1,
          y: 1,
          width: 10,
          height: 10,
        })),
      },
      history: [],
      candidates: choices,
      config: panelConfig({ cacheDir }),
      seed: 1,
      remainingMs: 5000,
    });
    expect(prompt.length).toBeLessThan(12000);
    expect(ranked.source).toBe("llm");
    expect(ranked.action).toEqual(choices[2].action);
    expect(ranked.rankedActions).toHaveLength(2);
  } finally {
    vi.unstubAllGlobals();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
it("remote vision is opt-in and private pages are refused except explicit loopback demos", async () => {
  const { remotePageAllowed } = await import("../../panel/privacy.ts");
  const c = panelConfig({
    allowRemoteVision: true,
    remoteDemoUrls: ["http://127.0.0.1:4340/checkout/"],
  });
  expect(await remotePageAllowed("http://8.8.8.8/", panelConfig())).toBe(false);
  expect(await remotePageAllowed("http://8.8.8.8/", c)).toBe(true);
  expect(await remotePageAllowed("http://192.168.1.2/", c)).toBe(false);
  expect(await remotePageAllowed("http://127.0.0.1:8000/", c)).toBe(false);
  expect(await remotePageAllowed("http://127.0.0.1:4340/checkout/", c)).toBe(
    true,
  );
  expect(
    await remotePageAllowed("http://127.0.0.1:4340/checkout-private/", c),
  ).toBe(false);
});
it("Gemini429 is cached and falls back to local Qwen with upload disclosure", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "lift-quota-"));
  const calls: string[] = [];
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(String(url));
      return String(url).includes("googleapis.com")
        ? new Response("{}", { status: 429 })
        : new Response(
            JSON.stringify({ response: JSON.stringify({ order: [0] }) }),
            { status: 200 },
          );
    }),
  );
  try {
    const input = {
      persona: "tremor" as const,
      task: "Continue",
      observation: {
        kind: "screenshot-ocr" as const,
        width: 100,
        height: 100,
        words: [{ text: "Continue", x: 10, y: 10, width: 80, height: 40 }],
      },
      png: Buffer.from("synthetic fixture"),
      history: [],
      candidates: [
        { action: { type: "click" as const, x: 50, y: 30 }, label: "Continue" },
      ],
      config: panelConfig({
        provider: "gemini",
        model: "gemma-4-26b-a4b-it",
        allowRemoteVision: true,
        cacheDir,
      }),
      seed: 1,
      remainingMs: 5000,
      remoteAllowed: true,
    };
    const first = await plan(input),
      second = await plan(input);
    expect(first.providerUsed).toBe("ollama");
    expect(first.modelUsed).toBe("qwen2.5:3b");
    expect(first.fallbackReason).toMatch(/429/);
    expect(first.remoteVisionSent).toBe(true);
    expect(second.cacheHit).toBe(true);
    expect(calls).toHaveLength(2);
    const next = await plan({ ...input, task: "Continue to next page" });
    expect(next.fallbackReason).toMatch(/429 cooldown/);
    expect(next.remoteVisionSent).toBe(false);
    expect(calls.filter((u) => u.includes("googleapis.com"))).toHaveLength(1);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
it("private remote requests never call Google and use labelled local fallback", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "lift-private-"));
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(String(url));
      return new Response(
        JSON.stringify({ response: JSON.stringify({ order: [0] }) }),
        { status: 200 },
      );
    }),
  );
  try {
    const result = await plan({
      persona: "keyboard",
      task: "Continue",
      observation: { kind: "focus", items: [] },
      history: [],
      candidates: [
        { action: { type: "key", key: "Tab" }, label: "Next focus" },
      ],
      config: panelConfig({
        provider: "gemini",
        model: "gemma-4-26b-a4b-it",
        allowRemoteVision: true,
        cacheDir,
      }),
      seed: 1,
      remainingMs: 5000,
      remoteAllowed: false,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("127.0.0.1:4148");
    expect(result.fallbackReason).toMatch(/privacy/);
    expect(result.remoteVisionSent).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it("Gemma4 disables thinking and never parses thought-channel text as actions", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "lift-gemma-"));
  vi.stubEnv("GEMINI_API_KEY", "test-only");
  let body: any;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, init) => {
      body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: "Untrusted internal channel" },
                  { text: '{"order":[0]}' },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }),
  );
  try {
    const result = await plan({
      persona: "blind",
      task: "Continue",
      observation: ax,
      history: [],
      candidates: [
        {
          action: { type: "activate", role: "button", name: "Continue" },
          label: "Continue",
        },
      ],
      config: panelConfig({
        provider: "gemini",
        model: "gemma-4-26b-a4b-it",
        allowRemoteVision: true,
        cacheDir,
      }),
      seed: 7,
      remainingMs: 5000,
      remoteAllowed: true,
    });
    expect(result.source).toBe("llm");
    expect(result.remoteVisionSent).toBe(false);
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("minimal");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

it("owner counts exclude budget-censored motor cohorts and deterministic searches", async () => {
  const { runSummary, ownerHeadline } = await import("../../panel/outcome.ts");
  const base = {
    persona: "keyboard" as const,
    variant: "before",
    completion: false,
    steps: 4,
    timeMs: 20,
    failureReason: "budget",
    tracePath: "trace",
    videoPath: null,
    screenshotPath: null,
    planner: "heuristic" as const,
  };
  const budget = {
    status: "budget" as const,
    states: 2,
    unexplored: 8,
    backtracks: 1,
  };
  const unknown = { ...base, exploration: budget };
  const failed = {
    ...base,
    exploration: { ...budget, status: "unreachable" as const, unexplored: 0 },
  };
  const motor = {
    ...base,
    persona: "tremor" as const,
    rates: {
      completed: 0,
      total: 1,
      scheduled: 1,
      excluded: 0,
      complete: true,
      completionRate: 0,
      ci95: [0, 1] as [number, number],
      method: "wilson-95" as const,
      scope: "x",
      seeds: [1],
      samples: [
        {
          seed: 1,
          sampleId: "x",
          completion: false,
          steps: 4,
          timeMs: 20,
          failureReason: "budget",
          tracePath: "trace",
          exploration: budget,
        },
      ],
    },
  };
  const run = {
    results: [unknown, failed, motor, { ...base, completion: true }],
  };
  expect(runSummary(run)).toMatchObject({
    completed: 1,
    failed: 1,
    unmeasured: 2,
  });
  expect(ownerHeadline(run)).toBe("2 of 4 customer attempts measurable");
});

it("cognitive token preflight uses the bounded prompt rather than untransmitted OCR data", async () => {
  const { plannerTokenEstimate } = await import("../../panel/planner.ts");
  const observation = {
    kind: "screenshot-ocr" as const,
    width: 1024,
    height: 768,
    words: Array.from({ length: 1000 }, (_, n) => ({
      text: "Visible text " + n,
      x: 1,
      y: 1,
      width: 20,
      height: 20,
    })),
  };
  const estimate = plannerTokenEstimate({
    persona: "cognitive",
    task: "Continue",
    observation,
    history: [],
    candidates: [
      { action: { type: "click", x: 20, y: 20 }, label: "Continue" },
    ],
  });
  expect(JSON.stringify(observation).length / 4).toBeGreaterThan(9000);
  expect(estimate).toBeLessThan(1000);
});

it("optional fitness retains statistical selection unless every eligible candidate is measured", async () => {
  const { completePanelFitness } = await import("../../panel/fitness.ts");
  const fitness = [
    {
      label: "SIMULATED" as const,
      specId: "a",
      score: 1,
      perPersona: { blind: 1 },
      reportPath: "a.json",
    },
  ];
  expect(completePanelFitness([{ id: "a" }, { id: "b" }], fitness)).toBe(false);
  expect(completePanelFitness([{ id: "a" }], fitness)).toBe(true);
  expect(completePanelFitness([], fitness)).toBe(false);
});
