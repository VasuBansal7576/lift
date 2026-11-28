import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { sampleSite } from "./sample.ts";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { loadConfig } from "../../fixer/config.ts";
const root = "/Users/vasu/Desktop/lift-ops/proofs/s5/agent-owner-report";
const sample = sampleSite();
await sample.start();
sample.deploy();
const browser = await chromium.launch();
try {
  await evaluateUrl(
    "http://127.0.0.1:4201/",
    loadConfig("scripts/s5/config.json"),
    root,
    browser,
    { record: false },
  );
  await new Promise<void>((ok, fail) => {
    const child = spawn(
      process.execPath,
      [
        "node_modules/tsx/dist/cli.mjs",
        "fixer/cli.ts",
        "agent-ready",
        "--tasks",
        "scripts/s5/tasks.json",
        "--result",
        join(root, "result.json"),
        "--out",
        join(root, "measured"),
        "--config",
        "scripts/s5/config.json",
      ],
      { stdio: "inherit" },
    );
    child.once("exit", (code) =>
      code === 0 ? ok() : fail(new Error("CLI failed")),
    );
    child.once("error", fail);
  });
  const server = createServer((_req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end(readFileSync(join(root, "report.html")));
  });
  await new Promise<void>((r) => server.listen(4205, "127.0.0.1", r));
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    await page.goto("http://127.0.0.1:4205/");
    await page
      .getByRole("heading", { name: "Agent-ready score", exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(root, "score.png") });
    await page.close();
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
} finally {
  await browser.close();
  await sample.close();
}
