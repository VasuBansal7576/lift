#!/usr/bin/env -S npx tsx
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { chromium } from "@playwright/test";
import { loadConfig, loadSecrets } from "./config.ts";
import { evaluateUrl, readResult } from "./evaluate.ts";
import { digest } from "./writer.ts";
import { renderReport } from "./report.ts";
import { serveReport } from "./server.ts";
import { exportApproved } from "./export.ts";
import { prepareEdge } from "./edge.ts";
import type { SiteResult } from "./types.ts";
import { sampleLocalVision } from "./vision-samples.ts";
import { stripSecretsFromText } from "../orchestrator/src/secrets.ts";
export async function main(argv = process.argv.slice(2)) {
  const [command, subject] = argv;
  const arg = (name: string, fallback?: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  loadSecrets();
  const c = loadConfig(arg("--config"));
  if (command === "instant") {
    const { serveInstant } = await import("./instant.ts");
    process.env.LIFT_LLM_CACHE ||= arg(
      "--cache",
      join(process.env.HOME || ".", "Desktop/lift-ops/llm-cache/s11"),
    );
    const app = await serveInstant(
      c,
      arg("--out", "artifacts/instant")!,
      Number(arg("--port", "4320")),
      argv.includes("--controls"),
    );
    console.log(
      `Lift instant: ${app.url} · local read-only scans; Ctrl-C closes browser and server`,
    );
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.once(signal, () => {
        void app.close().then(() => process.exit(0));
      });
    return;
  }
  if (command === "panel") {
    if (!subject || !arg("--task-file")) throw new Error("Usage: lift panel result.json --task-file task.json [--panel-config config.json]");
    const { attachPanel } = await import("../panel/owner.ts");
    const task = JSON.parse(readFileSync(arg("--task-file")!, "utf8"));
    const config = arg("--panel-config") ? JSON.parse(readFileSync(arg("--panel-config")!, "utf8")) : undefined;
    console.log(JSON.stringify(await attachPanel(subject, task, config)));
