import { chromium, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  copyFileSync,
  existsSync,
  renameSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { sampleSite } from "./sample.ts";
import { loadConfig, loadSecrets } from "../../fixer/config.ts";
import { installRuntime, applyRuntime } from "../../fixer/runtime.ts";
import {
  runTask,
  scoreTasks,
  validateTasks,
  type AgentReadyScore,
} from "../../agent-readiness/tasks.ts";
import {
  repairForAgent,
  evaluateAgentTasks,
} from "../../agent-readiness/evaluate.ts";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { OwnerFlag } from "../../fixer/flags.ts";
import { DeployGuard } from "../../guard/watch.ts";
import { digest } from "../../fixer/writer.ts";
import { prepareEdge } from "../../fixer/edge.ts";
import type { Approval } from "../../fixer/server.ts";
const root = resolve("/Users/vasu/Desktop/lift-ops/proofs/s5");
mkdirSync(root, { recursive: true });
const c = loadConfig("scripts/s5/config.json");
const mode = process.argv[2];
async function status(page: Page, text: string) {
  console.log(text);
  await page.evaluate((text) => {
    let node = document.getElementById("s5-recorder-caption");
    if (!node) {
      node = document.createElement("aside");
      node.id = "s5-recorder-caption";
      node.setAttribute("aria-hidden", "true");
      document.body.append(node);
    }
    node.textContent = new Date().toISOString() + " · " + text;
    node.style.cssText =
      "position:fixed;bottom:0;left:0;right:0;z-index:2147483647;background:#172638;color:#fff;font:17px/1.4 system-ui;padding:14px;border-top:3px solid #82e6be;pointer-events:none";
  }, text);
}
async function waitServer(url: string) {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Local server didn't start");
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null) return;
  const done = new Promise<void>((r) => child.once("exit", () => r()));
  child.kill("SIGTERM");
  await done;
}
if (mode === "passport") {
  const extension = resolve("dist/passport"),
    profile = mkdtempSync(join(tmpdir(), "lift-s5-passport-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
    viewport: { width: 1280, height: 900 },
    recordVideo: {
      dir: join(root, "passport-raw"),
      size: { width: 1280, height: 900 },
    },
  });
  try {
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker"));
    const id = new URL(worker.url()).host;
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/popup.html`);
    await page.getByRole("status").filter({ hasText: "Saved only" }).waitFor();
    for (const label of [
      "Reduce motion and pause autoplay",
      "Larger text",
      "Reading spacing and line focus",
      "Strong keyboard focus",
    ])
      await page.getByLabel(label, { exact: true }).check();
    await page
      .getByRole("button", { name: "Save on this device", exact: true })
      .click();
    const axe = await new AxeBuilder({ page }).analyze();
    writeFileSync(
      join(root, "popup-axe.json"),
      JSON.stringify(
        {
          violations: axe.violations.map((v) => v.id),
          at: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
    if (axe.violations.length) throw new Error("Popup not axe-clean");
    await page.keyboard.press("Tab");
    await page.setViewportSize({ width: 400, height: 1000 });
    await page.screenshot({
      path: join(root, "passport-popup.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    const results = [];
    for (const [name, url] of [
      ["books", "https://books.toscrape.com/"],
      ["python", "https://www.python.org/"],
      ["w3c", "https://www.w3.org/"],
      ["github-csp", "https://github.com/"],
    ]) {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(8000);
      const [tab] = await worker.evaluate(async () =>
        (globalThis as any).chrome.tabs.query({
          active: true,
          currentWindow: true,
        }),
      );
      const response = await worker.evaluate(
        async (tabId) =>
          (globalThis as any).chrome.tabs.sendMessage(tabId, {
            type: "lift-passport-status",
          }),
        tab.id,
      );
      const data = {
        name,
        url: page.url(),
        at: new Date().toISOString(),
        message: response.message,
        undoVisible: await page
          .getByRole("button", {
            name: "Undo Passport for this page",
            exact: true,
          })
          .isVisible()
          .catch(() => false),
      };
      results.push(data);
      await page.screenshot({ path: join(root, `passport-${name}.png`) });
      console.log(JSON.stringify(data));
      if (name === "github-csp") {
        try {
          const popupReady = context.waitForEvent("page", { timeout: 2500 });
          await worker.evaluate(async () =>
            (globalThis as any).chrome.action.openPopup(),
          );
          const popup = await popupReady;
          await popup.waitForLoadState();
          await popup.screenshot({
            path: join(root, "passport-csp-popup.png"),
          });
          await popup.close();
        } catch {
          /* Screenshot of original page + actual runtime response remain the evidence. */
        }
      }
    }
    writeFileSync(
      join(root, "passport-results.json"),
      JSON.stringify(results, null, 2),
    );
    await page.close();
    const video = await page.video()?.path();
    await context.close();
    if (video) copyFileSync(video, join(root, "passport.webm"));
  } finally {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  }
} else if (mode === "agent") {
  const site = spawn(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "scripts/serve-site.ts",
      "--port",
      "4200",
      "--edge-origin",
    ],
    { stdio: "ignore" },
  );
  const sample = sampleSite();
  await sample.start();
  sample.deploy();
  const browser = await chromium.launch({ headless: true });
  try {
    await waitServer("http://127.0.0.1:4200/checkout/");
    const tasks = validateTasks(
      JSON.parse(readFileSync("scripts/s5/tasks.json", "utf8")),
    );
    const task = tasks[0],
      rows: AgentReadyScore["tasks"] = [],
      outcomes = [];
    for (const repaired of [false, true]) {
      const context = await browser.newContext({
        viewport: { width: 640, height: 800 },
        bypassCSP: true,
        recordVideo: {
          dir: join(root, "agent-raw"),
          size: { width: 640, height: 800 },
        },
      });
      try {
        await installRuntime(context);
        const page = await context.newPage();
        await page.goto(task.url, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(500);
        const repair = async () => {
          if (repaired) await repairForAgent(page, c, task.specFile);
        };
        await repair();
        await status(
          page,
          `${repaired ? "AFTER" : "BEFORE"} · roles + labels only · synthetic local checkout`,
        );
        const outcome = await runTask(page, task, repair, async (text) => {
          await status(page, `${repaired ? "AFTER" : "BEFORE"} · ${text}`);
          await page.waitForTimeout(700);
        });
        outcomes.push(outcome);
        await status(
          page,
          `${repaired ? "AFTER" : "BEFORE"} · ${outcome.success ? "TASK COMPLETED" : "TASK FAILED"} · ${outcome.stepsCompleted}/${task.steps.length} steps`,
        );
        await page.screenshot({
          path: join(root, `agent-${repaired ? "after" : "before"}.png`),
        });
        await page.waitForTimeout(1800);
        await page.close();
        const path = await page.video()!.path();
        await context.close();
        copyFileSync(
          path,
          join(root, `agent-${repaired ? "after" : "before"}.webm`),
        );
      } finally {
        await context.close();
      }
    }
    rows.push({
      name: task.name,
      url: task.url,
      repair:
        "Existing checkout-treatment.json through shared runtime and axe gates",
      before: outcomes[0],
      after: outcomes[1],
    });
    const other = await evaluateAgentTasks(
      tasks.slice(1),
      c,
      join(root, "agent-eval"),
    );
    const score = scoreTasks([...rows, ...other.tasks]);
    writeFileSync(
      join(root, "agent-readiness.json"),
      JSON.stringify(score, null, 2),
    );
    console.log(JSON.stringify(score));
  } finally {
    await browser.close();
    await stop(site);
    await sample.close();
  }
} else if (mode === "guard") {
  process.env.LIFT_S2_FLAGSMITH_BACKEND = "selfhost";
  loadSecrets();
  if (existsSync(join(root, "guard")))
    renameSync(join(root, "guard"), join(root, "guard-attempt-" + Date.now()));
  const sample = sampleSite();
  await sample.start();
  const browser = await chromium.launch({ headless: true });
  let flag: OwnerFlag | undefined;
  try {
    const baseline = await evaluateUrl(
      "http://127.0.0.1:4201/",
      c,
      join(root, "guard-baseline"),
      undefined,
      { record: false },
    );
    if (!baseline.gate.passed)
      throw new Error(
        "Baseline failed safety gate: " + baseline.gate.reasons.join("; "),
      );
    flag = new OwnerFlag(baseline.finalUrl, baseline.spec.id);
    await flag.ensure();
    await flag.rollout(10);
    const approval: Approval = {
      specDigest: digest(baseline.spec),
      url: baseline.finalUrl,
      approvedAt: new Date().toISOString(),
      rollout: 10,
      flag: flag.name,
    };
    const receipt = join(root, "guard-baseline", "approval.json");
    writeFileSync(receipt, JSON.stringify(approval));
    const edge = await prepareEdge(baseline, join(root, "guard-edge"), 4203);
    const guard = new DeployGuard(baseline, approval, c, join(root, "guard"), {
      approvalFile: receipt,
      edgeConfig: join(edge.dir, "wrangler.toml"),
      edgeState: join(edge.dir, "state"),
    });
    let watchError: unknown;
    const watching = guard.run(10000);
    watching.catch((error) => {
      watchError = error;
    });
    for (
      let i = 0;
      i < 160 && !guard.events.some((e) => e.type === "checked") && !watchError;
      i++
    )
      await new Promise((r) => setTimeout(r, 250));
    if (watchError || !guard.events.some((e) => e.type === "checked")) {
      guard.stop();
      await watching;
      throw new Error("Watcher baseline check did not finish");
    }
    const context = await browser.newContext({
      viewport: { width: 1280, height: 850 },
      recordVideo: {
        dir: join(root, "guard-raw"),
        size: { width: 1280, height: 850 },
      },
    });
    try {
      await installRuntime(context);
      const page = await context.newPage();
      await page.goto("http://127.0.0.1:4201/");
      await status(
        page,
        "DEPLOY 1 · approved baseline · flag 10% on isolated self-hosted Flagsmith",
      );
      await page.waitForTimeout(2000);
      const deployAt = new Date().toISOString();
      sample.deploy();
      await page.reload();
      await status(
        page,
        "DEPLOY 2 · removed label + contrast regression · " + deployAt,
      );
      await page.waitForTimeout(2000);
      for (
        let i = 0;
        i < 480 && !guard.events.some((e) => e.type === "alert") && !watchError;
        i++
      )
        await page.waitForTimeout(250);
      if (watchError || !guard.events.some((e) => e.type === "alert"))
        throw new Error("Periodic watcher did not produce its alert");
      guard.stop();
      await watching;
      const candidate = JSON.parse(
        readFileSync(join(root, "guard", "candidate", "result.json"), "utf8"),
      );
      await page.reload();
      await applyRuntime(page, candidate.spec);
      await status(
        page,
        "GATED CANDIDATE PREVIEW · repaired new label + contrast · existing flag remains 0%",
      );
      await page.screenshot({ path: join(root, "guard-repaired.png") });
      await page.waitForTimeout(2500);
      const report = readFileSync(join(root, "guard", "index.html"), "utf8");
      const server = createServer((_req, res) => {
        res.setHeader("Content-Type", "text/html");
        res.end(report);
      });
      await new Promise<void>((r) => server.listen(4202, "127.0.0.1", r));
      try {
        await page.goto("http://127.0.0.1:4202/");
        await page.screenshot({ path: join(root, "guard-alert.png") });
        await page.waitForTimeout(4000);
      } finally {
        await new Promise<void>((r) => server.close(() => r()));
      }
      await page.close();
      const video = await page.video()!.path();
      await context.close();
      copyFileSync(video, join(root, "guard.webm"));
      console.log(
        JSON.stringify({
          deployAt,
          events: guard.events,
          rollout: (await flag.read()).rollout,
        }),
      );
    } finally {
      await context.close();
      guard.stop();
      await watching;
    }
  } finally {
    if (flag) await flag.rollout(0);
    await browser.close();
    await sample.close();
  }
} else throw new Error("Use passport | agent | guard");
