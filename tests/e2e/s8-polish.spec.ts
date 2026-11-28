import { expect, test } from "@playwright/test";
import { installRuntime, applyRuntime } from "../../fixer/runtime.ts";
import { collect } from "../../fixer/scan.ts";
import { loadConfig } from "../../fixer/config.ts";
import { fallbackOps } from "../../fixer/rules.ts";
import { EventLog } from "../../orchestrator/src/log.ts";
import { startUiServer } from "../../orchestrator/src/ui-server.ts";
import completed1739 from "../fixtures/s3-completed-1739.json" with { type: "json" };

test("accepted completed 1739 record renders its metric and full-run timing", async ({ page }) => {
  const log = new EventLog(false);
  log.setPhase("complete");
  log.snapshot = completed1739.state;
  const ui = await startUiServer(log, 0);
  try {
    await page.goto(ui.url);
    // The completed winner is 1739, even though the last generation is 1748.
    await expect(page.locator("#exp-id")).toHaveText("1739");
    await expect(page.locator("#metric-id")).toHaveText("580");
    await expect(page.locator("#time-saved")).toContainText("384.5 min saved");
    await expect(page.locator("#time-saved")).toContainText("40.5 min wall");
    await expect(page.locator("#time-saved")).toContainText("manual 425 min");
  } finally { await ui.close(); }
});

test("resumed evidence UI renders the last recorded role messages", async ({ page }) => {
  const roles = ["scanner", "mutator", "gatekeeper", "flag", "traffic"] as const;
  const original = new EventLog(false);
  for (const role of roles) original.emit(role, "done", `Actual recorded ${role} result`);
  const checkpoint = JSON.parse(JSON.stringify(original.livePayload()));
  const resumed = new EventLog(false, checkpoint.events);
  resumed.emit("analyst", "wait", "Collecting results");
  const ui = await startUiServer(resumed, 0);
  try {
    await page.goto(ui.url);
    for (const role of roles) await expect(page.locator("#agents")).toContainText(`Actual recorded ${role} result`);
  } finally { await ui.close(); }
});

test("writer and runtime clear duplicate control-image alts and preserve unique or image-only names", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ bypassCSP: true });
  try {
    await installRuntime(context);
    const page = await context.newPage();
    await page.goto(baseURL!);
    await page.setContent(`<html lang="en"><title>Products</title><body><main><h1>Products</h1>
      <a href="/one"><img id="link" alt=" Travel   bag " width="60" height="60">Travel bag</a>
      <button><img id="button" alt="Add bag" width="60" height="60"><span>Add bag</span></button>
      <a href="/two"><img id="only" alt="Red bag" width="60" height="60"></a>
      <button><img id="unique" alt="Blue bag side view" width="60" height="60">Add bag</button>
      <a href="/three"><img id="hidden" alt="Hidden label" width="60" height="60"><span hidden>Hidden label</span></a>
    </main></body></html>`);
    const c = loadConfig();
    const scan = { ...await collect(page, c), tasks: {} as any, tree: "" };
    const ops = fallbackOps(scan, c).ops.filter(op => op.op === "setAttribute" && op.name === "alt" && op.value === "");
    expect(ops.map(op => "selector" in op && op.selector).sort()).toEqual(["#button", "#link"]);
    const result = await applyRuntime(page, { id: "redundant", version: 0, ops });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    for (const id of ["button", "link"]) await expect(page.locator("#" + id)).toHaveAttribute("alt", "");
    for (const id of ["only", "unique", "hidden"]) {
      const rejected = await applyRuntime(page, { id: "reject-" + id, version: 0, ops: [{op:"setAttribute",selector:"#"+id,name:"alt",value:""}] });
      expect(rejected.ok).toBe(false);
    }
    await page.locator("#button").evaluate(e => e.parentElement!.querySelector("span")!.textContent = "Different action");
    await expect(page.locator("#button")).toHaveAttribute("alt", "Add bag");
  } finally { await context.close(); }
});
