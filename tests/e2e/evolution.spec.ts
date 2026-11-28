import { test, expect } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { gatePopulation } from "../../orchestrator/src/evolution/gate.ts";
import {
  DEFAULT_EVOLUTION_CONFIG as config,
  type TaskContract,
} from "../../orchestrator/src/evolution/config.ts";
import { runTaskPersona } from "../../orchestrator/src/evolution/personas.ts";
import { EventLog } from "../../orchestrator/src/log.ts";
import type { EvolutionCandidate } from "../../orchestrator/src/evolution/mutator.ts";

const task: TaskContract = {
  entry: [],
  fields: [{ selector: "#contact", value: "Ada" }],
  submit: "#send",
  success: "#done",
};
let server: Server;
let origin: string;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const blocked = req.url?.startsWith("/blocked");
    res.setHeader("Content-Type", "text/html");
    res.end(
      `<!doctype html><html lang="en"><title>Independent contact form</title><style>body{background:white;color:black}input,button{min-width:80px;min-height:44px}button:focus-visible{outline:3px solid black}label{display:block}</style><main><h1>Contact</h1><p id="copy">Send a request</p><form onsubmit="event.preventDefault();document.querySelector('#done').hidden=false"><label>Name<input id="contact"></label>${blocked ? '<div id="send" onclick="document.querySelector(\'#done\').hidden=false">Send</div>' : '<button id="send">Send</button>'}</form><p id="done" hidden>Received</p></main></html>`,
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No port");
  origin = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  await new Promise<void>((r, j) => server.close((e) => (e ? j(e) : r())));
});
test("all six personas complete an independently served accessible task", async ({
  browser,
}) => {
  for (const persona of [
    "mouse",
    "keyboard",
    "screen-reader",
    "low-vision",
    "motor",
    "cognitive-load",
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(origin);
      expect(
        (await runTaskPersona(page, persona, task, config, () => 0.5))
          .converted,
        persona,
      ).toBe(true);
    } finally {
      await context.close();
    }
  }
});
test("measured keyboard success follows the served barrier when arm names move", async ({
  page,
}) => {
  const visit = async (path: string) => {
    await page.goto(origin + path);
    return (await runTaskPersona(page, "keyboard", task, config)).converted;
  };
  expect(await visit("/open?arm=alpha")).toBe(true);
  expect(await visit("/blocked?arm=beta")).toBe(false);
  expect(await visit("/blocked?arm=alpha")).toBe(false);
  expect(await visit("/open?arm=beta")).toBe(true);
});
test("gate rejects runtime-invalid and axe-invalid candidates before traffic and preserves an accessible candidate", async ({
  browser,
}) => {
  const candidate = (id: string, bad: boolean): EvolutionCandidate => ({
    spec: {
      id,
      version: 0,
      ops: bad
        ? [
            {
              op: "setAttribute",
              selector: "#copy",
              name: "aria-required",
              value: "true",
            },
          ]
        : [{ op: "setText", selector: "#copy", text: "Send your request" }],
    },
    title: id,
    kind: "llm",
    fromRules: [],
    lineage: { parents: [], crossover: false, mutated: true, source: "gemini" },
  });
  const rows = await gatePopulation(
    browser,
    { url: origin, task },
    config,
    [candidate("safe", false), candidate("regressed", true), {
      ...candidate("unobserved-control", false),
      spec: { id: "unobserved-control", version: 0, ops: [
        { op: "setAttribute", selector: "#copy", name: "role", value: "checkbox" },
      ] },
    }],
    null,
    new EventLog(false),
  );
  expect(rows[0].passed, rows[0].reason).toBe(true);
  expect(rows[1].apply.ok).toBe(true);
  expect(rows[1].passed).toBe(false);
  expect(rows[1].reason).toContain("aria-allowed-attr");
  expect(rows[2].apply.ok).toBe(false);
  expect(rows[2].passed).toBe(false);
  expect(rows[2].reason).toContain("use atomic named activation promotion");
});
