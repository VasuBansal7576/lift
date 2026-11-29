import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runPanel } from "../../panel/index.ts";
import type { PageFactory } from "../../panel/types.ts";
const out = process.argv[2] ?? "/tmp/lift-s12-browser-check";
await mkdir(out, { recursive: true });
const factory: PageFactory = async (context) => {
  await context.route("http://panel-test.invalid/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><title>Journey</title><style>button{width:180px;height:60px}#dom-private-canary{color:red}</style><div id="dom-private-canary" onclick="document.querySelector('p').textContent='Destination reached'">★</div><p>Start</p></html>`,
    }),
  );
  const page = await context.newPage();
  await page.goto("http://panel-test.invalid/");
  return page;
};
const report = await runPanel({
  pageFactory: factory,
  personas: ["blind", "keyboard"],
  task: {
    description: "Proceed",
    success: { kind: "text", includes: "Destination reached" },
  },
  seed: 91,
  config: { provider: "heuristic", maxSteps: 6 },
  outputDir: resolve(out, "boundary"),
  variant: {
    id: "before",
    apply: async (page) => {
      await page.locator("#dom-private-canary").evaluate((el) => {
        if (el.tagName === "BUTTON") return;
        const button = document.createElement("button");
        button.id = el.id;
        button.textContent = "Proceed";
        button.onclick = (el as HTMLElement).onclick;
        el.replaceWith(button);
      });
    },
  },
});
assert.equal(report.before.completed, 0);
assert.equal(
  report.after?.completed,
  2,
  "a variant named before must still be injected",
);
for (const run of [report.before, report.after!])
  for (const r of run.results) {
    assert.ok(r.videoPath);
    assert.ok(r.screenshotPath);
    const trace = JSON.parse(await readFile(r.tracePath, "utf8"));
    for (const row of trace.trace) {
      if (!row.observation) continue;
      assert.equal(
        row.observation.kind,
        r.persona === "blind" ? "accessibility" : "focus",
      );
      assert.ok(
        !JSON.stringify(row.observation).includes("dom-private-canary"),
        "DOM ID leaked to planner",
      );
      if (r.persona === "keyboard")
        assert.ok(
          row.observation.items.length <= 1,
          "future controls leaked into keyboard perception",
        );
      assert.ok(
        !row.action || !["click", "scroll"].includes(row.action.type),
        "unconstrained blind/keyboard action",
      );
    }
  }
let posts = 0;
const readOnly = await runPanel({
  pageFactory: async (context) => {
    await context.route("http://panel-submit.invalid/**", async (route) => {
      if (route.request().method() === "POST") posts++;
      await route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><title>Read only</title><form action="/write" method="POST"><button>Submit</button></form></html>`,
      });
    });
    const page = await context.newPage();
    await page.goto("http://panel-submit.invalid/");
    return page;
  },
  personas: ["blind"],
  task: { description: "Submit", success: { kind: "url", includes: "/write" } },
  config: { provider: "heuristic", maxSteps: 2 },
  outputDir: resolve(out, "read-only"),
});
assert.equal(posts, 0, "read-only panel submitted a form");
assert.equal(readOnly.before.completed, 0);
const cognitive = await runPanel({
  pageFactory: async (context) => {
    const page = await context.newPage();
    await page.goto(
      'data:text/html,<dialog open aria-modal="true"><button>Proceed</button></dialog>',
    );
    return page;
  },
  personas: ["cognitive"],
  task: {
    description: "Proceed",
    success: { kind: "text", includes: "Never present" },
  },
  config: {
    provider: "heuristic",
    cognitive: {
      maxSteps: 1,
      maxTimeMs: 15000,
      maxTokens: 4000,
      distractionCost: 2,
    },
  },
  outputDir: resolve(out, "cognitive"),
});
assert.equal(cognitive.before.results[0].completion, false);
assert.match(cognitive.before.results[0].failureReason!, /Cognitive.*budget/);
assert.equal(cognitive.before.results[0].steps, 0);
const originalFetch = globalThis.fetch;
let adversarial;
try {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        response: JSON.stringify({
          type: "activate",
          role: "link",
          name: "Home",
        }),
      }),
      { status: 200 },
    );
  adversarial = await runPanel({
    pageFactory: async (context) => {
      await context.route("http://search-control.invalid/**", (route) =>
        route.fulfill({
          contentType: "text/html",
          body:
            new URL(route.request().url()).pathname === "/wrong"
              ? "<html><title>Dead end</title><h1>No onward controls</h1></html>"
              : "<html><title>Route choice</title><a href=\"/wrong\">Home</a><button onclick=\"document.querySelector('p').textContent='Destination reached'\">Continue</button><p>Start</p></html>",
        }),
      );
      const page = await context.newPage();
      await page.goto("http://search-control.invalid/");
      return page;
    },
    personas: ["blind"],
    task: {
      description: "Continue",
      success: { kind: "text", includes: "Destination reached" },
    },
    config: {
      provider: "ollama",
      cacheDir: resolve(out, "mock-ranking-cache"),
      maxSteps: 12,
    },
    outputDir: resolve(out, "adversarial-ranker"),
  });
} finally {
  globalThis.fetch = originalFetch;
}
assert.equal(
  adversarial.before.completed,
  1,
  "a wrong LLM preference hid an available route",
);
assert.ok(
  adversarial.before.results[0].exploration!.backtracks >= 1,
  "wrong branch was not backtracked",
);
await writeFile(
  resolve(out, "checks.json"),
  JSON.stringify(
    {
      passed: 8,
      checks: [
        "accessible name repair changes real completion",
        "before-named variant injection",
        "blind AX-only trace",
        "keyboard focused-node-only trace",
        "videos and screenshots saved",
        "read-only blocks form submission",
        "cognitive modal consumes budget",
        "adversarial LLM ranking backtracks to available route",
      ],
      reportPaths: [report.jsonPath, readOnly.jsonPath, cognitive.jsonPath],
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ passed: 8, out }));
