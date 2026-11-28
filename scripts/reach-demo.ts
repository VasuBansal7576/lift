import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { TalkAgent } from "../fixer/reach/talk.ts";
import { reachServer } from "./reach-server.ts";
import { installRuntime, applyRuntime } from "../fixer/runtime.ts";
import { loadConfig } from "../fixer/config.ts";
import { collect, taskProbe } from "../fixer/scan.ts";
import { writeSpec } from "../fixer/writer.ts";
import { newViolations } from "../fixer/evaluate.ts";
const c = loadConfig();
c.gemini.enabled = false;
c.vision.local.enabled = false;
c.ocr.enabled = false;
const out = resolve(
  process.argv.includes("--record")
    ? "artifacts/reach-talk-record"
    : "artifacts/reach-talk",
);
mkdirSync(out, { recursive: true });
let server;
try {
  server = await reachServer();
} catch (e: any) {
  if (e.code !== "EADDRINUSE") throw e;
}
const browser = await chromium.launch({
  headless: process.argv.includes("--record"),
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  ...(process.argv.includes("--record")
    ? { recordVideo: { dir: out, size: { width: 1280, height: 900 } } }
    : {}),
});
try {
  await installRuntime(context);
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4220/");
  const agent = new TalkAgent(page);
  await page.exposeFunction("__liftTalk", (text: string) =>
    agent.command(text),
  );
  await page.evaluate(
    `import('/runtime/reach-talk.js').then(m=>m.mountTalk(window.__liftTalk))`,
  );
  const repair = async () => {
    const before = await collect(page, c);
    const proposal = await writeSpec(
      page,
      { ...before, ...(await taskProbe(page, c, async () => {})) },
      c,
      join(out, "cache"),
    );
    const applied = await applyRuntime(page, proposal.spec);
    const after = await collect(page, c);
    if (!applied.ok || newViolations(before.findings, after.findings)) {
      writeFileSync(
        join(out, "failed-gate.json"),
        JSON.stringify(
          {
            applied,
            spec: proposal.spec,
            before: before.findings,
            after: after.findings,
          },
          null,
          2,
        ),
      );
      throw Error("Shop patch failed axe/runtime gate");
    }
    await page.evaluate(() => {
      document.getElementById("stage")!.textContent =
        "Lift repaired · guarded runtime";
    });
    return { before, proposal, applied, after };
  };
  await page.exposeFunction("__liftRepair", async () => {
    await repair();
    return "Lift repairs passed the runtime and axe gates.";
  });
  if (!process.argv.includes("--record"))
    await page.evaluate(
      `(()=>{const b=document.createElement('button');b.textContent='Apply Lift repairs';b.onclick=async()=>{b.disabled=true;try{b.textContent=await window.__liftRepair();}catch{b.textContent='Repair blocked by gate';}};document.body.append(b);})()`,
    );

  if (process.argv.includes("--record")) {
    const log: { command: string; response: string | null }[] = [];
    const command = async (text: string) => {
      await page.getByRole("textbox", { name: "Voice command" }).fill(text);
      await page.getByRole("button", { name: "Run command" }).click();
      await page.waitForTimeout(800);
      await page
        .getByRole("status", { name: "Voice result" })
        .scrollIntoViewIfNeeded();
      log.push({
        command: text,
        response: await page
          .getByRole("status", { name: "Voice result" })
          .textContent(),
      });
    };
    await command("add to cart");
    await page.screenshot({ path: join(out, "before.png") });
    const { before, proposal, applied, after } = await repair();
    await command("find a jacket");
    await command("add to cart");
    await command("read the total");
    await command("go to checkout");
    await page.screenshot({
      fullPage: true,
      path: join(out, "confirmation.png"),
    });
    await command("confirm");
    await page.screenshot({ fullPage: true, path: join(out, "after.png") });
    writeFileSync(
      join(out, "result.json"),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          log,
          applied,
          gate: {
            newViolations: newViolations(before.findings, after.findings),
          },
          spec: proposal.spec,
          speech:
            "Commands typed into the same command path; physical microphone not verified",
        },
        null,
        2,
      ),
    );
    await page.waitForTimeout(1500);
    await page.close();
    const video = await page.video()?.path();
    if (video) copyFileSync(video, join(out, "talk-to-buy.webm"));
  } else {
    console.log("Talk demo open. Local only. Close the browser to stop.");
    await new Promise<void>((r) => browser.on("disconnected", () => r()));
  }
} finally {
  await context.close();
  await browser.close();
  server?.close();
}
