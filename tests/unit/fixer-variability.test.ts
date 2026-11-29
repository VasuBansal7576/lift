/** Synthetic fault injection at the candidate boundary. Axe, DOM identities,
 * untreated sampling, task/visual gates and final traffic decision are real.
 * The deliberately bad candidate bypasses runtime name-preservation so this
 * tests the independent scan gate, not that the runtime allows name removal.
 */
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "@playwright/test";
const fault = vi.hoisted(() => ({ removeName: false, insertLate: false, insertAfterCollect: false }));
vi.mock("../../fixer/writer.ts", async original => ({
  ...(await original<typeof import("../../fixer/writer.ts")>()),
  writeSpec: vi.fn(async () => ({
    spec: { id: "synthetic-gate-candidate", version: 0, ops: [
      { op: "setAttribute", selector: "#named", name: "lang", value: "en-Latn" },
    ] },
    pending: [], rejected: [], evidence: [], visionSamples: [], llmCalls: 0,
    writer: "synthetic gate fault injection; no model",
  })),
}));
vi.mock("../../fixer/runtime.ts", async original => {
  const actual = await original<typeof import("../../fixer/runtime.ts")>();
  return { ...actual, applyRuntime: async (...args: Parameters<typeof actual.applyRuntime>) => {
    if (!fault.removeName) return actual.applyRuntime(...args);
    // Deliberately inject a name-removing candidate downstream of the runtime's
    // own independent guards. Do not mock scans, finding identities or verdicts.
    await args[0].evaluate(insertLate => {
      if (insertLate) (window as any).startLateInsertion();
      document.getElementById("named")!.removeAttribute("aria-label");
    }, fault.insertLate);
    if (fault.insertLate) await args[0].waitForSelector("#late-18", { state: "attached" });
    return { ok: true, ops: [] };
  } };
});
vi.mock("../../fixer/scan.ts", async original => {
  const actual = await original<typeof import("../../fixer/scan.ts")>();
  return { ...actual, collect: async (...args: Parameters<typeof actual.collect>) => {
    const snapshot = await actual.collect(...args);
    if (fault.insertAfterCollect) {
      fault.insertAfterCollect = false;
      // Deterministic scheduling boundary; real source timer and real axe scans.
      await args[0].evaluate(() => (window as any).startLateInsertion());
      await args[0].waitForSelector("#late-18", { state: "attached" });
    }
    return snapshot;
  } };
});
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { newAxeFindings, stableAxe } from "../../fixer/stability.ts";
import { collect } from "../../fixer/scan.ts";
import { loadConfig } from "../../fixer/config.ts";
let browser: Browser, server: Server, origin: string, changingLoads = 0;
const c = loadConfig();
c.allowLocal = true;
c.requestIntervalMs = 0;
c.settleMs = 20;
c.stepMs = 0;
c.keyboardSteps = 1;
c.hoverProbeLimit = 0;
c.gemini.enabled = false;
c.vision.local.enabled = false;
c.ocr.enabled = false;
c.fingerprints.enabled = false;
c.fingerprints.learn = false;
const markup = (insertOnLoad: boolean) => `<!doctype html><html lang="en"><title>Synthetic variability gate</title><main><h1>Synthetic gate fixture</h1><p>This public information page offers help about services and documents. Read the information and contact the support team for assistance.</p><div id="existing" role="link" style="width:1px;height:1px"></div><div id="named" role="link" aria-label="Open report" style="width:30px;height:30px"></div></main><script>
window.startLateInsertion = () => setTimeout(() => {
 if (document.getElementById('late-0')) return;
 const fragment = document.createDocumentFragment();
 for (let i=0;i<19;i++) {
  const node=document.createElement('div');node.id='late-'+i;
  node.setAttribute('role','link');node.style.cssText='width:1px;height:1px';
  fragment.append(node);
 }
 document.querySelector('main').append(fragment);
}, 0);
${insertOnLoad ? "window.startLateInsertion();" : ""}
</script></html>`;
beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((req,res) => {
    if (req.url === "/robots.txt") { res.statusCode=404;res.end();return; }
    res.setHeader("Content-Type","text/html; charset=utf-8");
    const changing = req.url === "/changing";
    if (changing) changingLoads++;
    res.end(markup(changing && changingLoads > 1));
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  origin=`http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => { await browser?.close();await new Promise<void>(resolve=>server.close(()=>resolve())); });
beforeEach(() => { fault.removeName=false;fault.insertLate=false;fault.insertAfterCollect=false;changingLoads=0; });
async function run(path:string, name:string) {
  const out=mkdtempSync(join(tmpdir(),"lift-variability-"));
  try {
    const result=await evaluateUrl(origin+path,c,out,browser,{record:false});
    if(process.env.LIFT_VARIABILITY_PROOF) {
      mkdirSync(process.env.LIFT_VARIABILITY_PROOF,{recursive:true});
      writeFileSync(join(process.env.LIFT_VARIABILITY_PROOF,name+".json"),JSON.stringify(result,null,2));
    }
    return result;
  } finally {rmSync(out,{recursive:true,force:true});}
}
describe("untreated variability never authorises a harmful candidate",()=>{
  it("does not erase an observed in-document insertion after two later scans agree", async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(origin);
      fault.insertAfterCollect = true;
      const changed = await stableAxe(page, c);
      expect(changed.snapshot.findings.filter(f => f.rule === "aria-command-name")).toHaveLength(20);
      expect(changed.stable).toBe(false);
      // A separate audit of a now static document can still be stable.
      expect((await stableAxe(page, c)).stable).toBe(true);
    } finally { await context.close(); }
  });
  it("withholds a changing untreated directory even when later loads converge",async()=>{
    const result=await run("/changing","converged-untreated");
    expect(result.before.findings.filter(f=>f.rule==="aria-command-name")).toHaveLength(1);
    expect(result.after.findings.filter(f=>f.rule==="aria-command-name")).toHaveLength(20);
    expect(result.gate.status).toBe("unstable");
    expect(result.stability?.untreatedAxeStable).toBe(false);
    expect(result.gate.passed).toBe(false);
    expect(result.spec.ops).toEqual([]);
    expect(result.score).toBe(0);
  },30000);
  it("retains name-loss evidence and withholds a patch beside timed untreated insertion",async()=>{
    // Establish the untreated effect of exactly the same independent timer.
    const context=await browser.newContext();
    try {
      const page=await context.newPage();await page.goto(origin);
      const before=await collect(page,c,{evidence:false});
      await page.evaluate(()=>(window as any).startLateInsertion());
      await page.waitForSelector("#late-18",{state:"attached"});
      const untreated=await collect(page,c,{evidence:false});
      expect(newAxeFindings(before.findings,untreated.findings)).toHaveLength(19);
      expect(await page.locator("#named").getAttribute("aria-label")).toBe("Open report");
    } finally {await context.close();}
    fault.removeName=true;fault.insertLate=true;
    const result=await run("/","name-loss-with-timer");
    expect(result.before.findings.filter(f=>f.rule==="aria-command-name")).toHaveLength(1);
    const observed=newAxeFindings(result.before.findings,result.after.findings);
    expect(observed.filter(f=>f.rule==="aria-command-name")).toHaveLength(20);
    expect(observed.some(f=>f.selector==="#named")).toBe(true);
    expect(result.stability?.observedNewAxeFindings).toBe(20);
    expect(result.gate.reasons).toContain("20 additional axe node/rule findings observed; causality not attributed on unstable page");
    expect(result.gate.passed).toBe(false);
    expect(result.gate.status).toBe("unstable");
    expect(result.spec.ops).toEqual([]);
    expect(result.score).toBe(0);
  },30000);
  it("blocks the same name-removing patch without untreated insertion",async()=>{
    fault.removeName=true;
    const result=await run("/","name-loss-stable");
    expect(result.after.findings.some(f=>f.rule==="aria-command-name"&&f.selector==="#named")).toBe(true);
    expect(result.metrics.new_violations_introduced).toBe(1);
    expect(result.gate.status).toBe("blocked");
    expect(result.gate.reasons).toContain("1 new axe node/rule violations");
    expect(result.gate.passed).toBe(false);
    expect(result.spec.ops).toEqual([]);
  },30000);
});
