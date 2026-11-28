import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import type { SiteResult } from "../fixer/types.ts";
/** Local Worker KV only; never deploy or write remote KV from an unattended watcher. */
export async function stageLocalCandidate(
  result: SiteResult,
  candidateDir: string,
  config: string,
  state: string,
) {
  if (!result.gate.passed) throw new Error("Cannot stage a rejected candidate");
  const path = resolve(candidateDir, "spec.json");
  writeFileSync(path, JSON.stringify(result.spec, null, 2));
  const argv = [
    resolve("node_modules/wrangler/bin/wrangler.js"),
    "kv",
    "key",
    "put",
    result.spec.id,
    "--path",
    path,
    "--binding",
    "SPECS",
    "--local",
    "--config",
    resolve(config),
    "--persist-to",
    resolve(state),
  ];
  await new Promise<void>((ok, fail) => {
    const child = spawn(process.execPath, argv, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      fail(new Error("Local KV staging timeout"));
    }, 30000);
    child.once("error", (e) => {
      clearTimeout(timer);
      fail(e);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? ok() : fail(new Error("Local KV staging failed"));
    });
  });
}
