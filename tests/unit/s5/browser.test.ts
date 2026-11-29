import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { loadConfig } from "../../../fixer/config.ts";
import { collect } from "../../../fixer/scan.ts";
import { collectDom } from "../../../fixer/dom.ts";
import { installRuntime } from "../../../fixer/runtime.ts";
import { repairForAgent } from "../../../agent-readiness/evaluate.ts";
import { runTask } from "../../../agent-readiness/tasks.ts";
let browser: Browser, server: Server, url: string;
const config = loadConfig();
beforeAll(async () => {
  server = createServer((_req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<!doctype html><html lang="en"><head><title>Independent checkout</title></head><body><main><h1>Order</h1><p id="contrast" style="color:#aaa;background:white">Delivery instructions</p><p>Email address</p><input id="field" type="email"><button title="Show basket"></button><p id="outcome" role="status"></p><script>document.querySelector("button").onclick=()=>document.getElementById("outcome").textContent="Basket opened"</script></main></body></html>',
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as any).port}/`;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await new Promise<void>((r) => server.close(() => r()));
});
describe("shared browser rules and runtime", () => {
  it("shares the same DOM evidence and completes an untuned tree-only task after automatic repair", async () => {
    const context = await browser.newContext({ bypassCSP: true });
    await installRuntime(context);
    try {
      const page = await context.newPage();
      await page.goto(url);
      const a = await collect(page, config),
        b = await page.evaluate(collectDom, { ...config, findings: a.findings.filter(f => f.source === "axe") });
      expect(b.elements).toEqual(a.elements.map(({ language, ...domEvidence }) => domEvidence));
      const task = {
        name: "Open basket",
        url,
        localDemo: true,
        steps: [
          {
            by: "label" as const,
            name: "Email address",
            action: "fill" as const,
            value: "demo@example.test",
          },
          {
            by: "role" as const,
            role: "button",
            name: "Show basket",
            action: "click" as const,
          },
          {
            by: "role" as const,
            role: "main",
            name: "",
            action: "text" as const,
            value: "Basket opened",
          },
        ],
      };
      expect((await runTask(page, task)).success).toBe(false);
      expect(await repairForAgent(page, config)).toBe(true);
      expect((await runTask(page, task)).success).toBe(true);
    } finally {
      await context.close();
    }
  });
  it("undo revokes exactly the returned transaction and preserves unrelated changes", async () => {
    const context = await browser.newContext({ bypassCSP: true });
    await installRuntime(context);
    try {
      const page = await context.newPage();
      await page.goto(url);
      const result = await page.evaluate(`(async()=>{
        const m=await import('/__lift_audit_runtime/runtime.js');
        const a=m.applyPatchSpec({id:'one',version:0,ops:[{op:'setAttribute',selector:'#field',name:'aria-label',value:'Email address'}]});
        const b=m.applyPatchSpec({id:'two',version:0,ops:[{op:'setAttribute',selector:'button',name:'aria-label',value:'Show basket'}]});
        a.undo(); a.undo();
        const answer={field:document.getElementById('field').getAttribute('aria-label'),button:document.querySelector('button').getAttribute('aria-label')};
        b.undo(); return answer;
      })()`);
      expect(result).toEqual({ field: null, button: "Show basket" });
    } finally {
      await context.close();
    }
  });
  it("reapplies a revoked identical stylesheet before its contrast gate", async () => {
    const context = await browser.newContext({ bypassCSP: true });
    await installRuntime(context);
    try {
      const page = await context.newPage();
      await page.goto(url);
      const result = await page.evaluate(`(async()=>{
        const m=await import('/__lift_audit_runtime/runtime.js');
        const spec={id:'contrast-repeat',version:0,ops:[{op:'injectCSS',rules:[{selector:{id:'contrast'},declarations:[{property:'color',value:'#111111',important:true}]}]}]};
        const first=m.applyPatchSpec(spec); first.undo();
        const original=getComputedStyle(document.getElementById('contrast')).color;
        const second=m.applyPatchSpec(spec);
        const repaired=getComputedStyle(document.getElementById('contrast')).color;
        second.undo(); return {first:first.ok,second:second.ok,original,repaired};
      })()`);
      expect(result).toEqual({
        first: true,
        second: true,
        original: "rgb(170, 170, 170)",
        repaired: "rgb(17, 17, 17)",
      });
    } finally {
      await context.close();
    }
  });
});

it("rejects re-enabling a revoked colour sheet when the author has since improved contrast", async () => {
  const context = await browser.newContext({ bypassCSP: true });
  await installRuntime(context);
  try {
    const page = await context.newPage(); await page.goto(url);
    const result = await page.evaluate<{ first: boolean; again: boolean; error?: string; color: string }>(`(async()=>{
      const m=await import('/__lift_audit_runtime/runtime.js');
      const spec={id:'reapply-ratio',version:0,ops:[{op:'injectCSS',rules:[{selector:{id:'contrast'},declarations:[{property:'color',value:'#555555',important:true}]}]}]};
      const first=m.applyPatchSpec(spec); first.undo();
      document.getElementById('contrast').style.color='#000000';
      const again=m.applyPatchSpec(spec);
      return {first:first.ok,again:again.ok,error:again.error,color:getComputedStyle(document.getElementById('contrast')).color};
    })()`);
    expect(result.first).toBe(true); expect(result.again).toBe(false);
    expect(result.error).toContain("contrast ratio decreased"); expect(result.color).toBe("rgb(0, 0, 0)");
  } finally { await context.close(); }
});
