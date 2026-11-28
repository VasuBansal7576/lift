/** Re-check saved provider drafts without spending another LLM call or creating traffic/flags. */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { serveSites } from "../../agent/src/serve.ts";
import { parseEvolutionConfig, loadTargets } from "../src/evolution/config.ts";
import { gatePopulation } from "../src/evolution/gate.ts";
import { EventLog } from "../src/log.ts";
import { assertAllowedUrl } from "../src/loopback.ts";
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  if (i < 0) throw new Error(`${name} required`);
  return process.argv[i + 1];
};
async function main() {
  const state = JSON.parse(readFileSync(arg("--state"), "utf8"));
  const target = loadTargets(arg("--targets"))[0];
  const config = parseEvolutionConfig({
    ...state.evolution.config,
    apply: false,
  });
  assertAllowedUrl(target.url, config.allowRemote, "target");
  const out = resolve(arg("--out"));
  mkdirSync(resolve(out, "g1"), { recursive: true });
  const site = await serveSites(Number(new URL(target.url).port), {
    allowMock: true,
  });
  if (site.reused) throw new Error("Need an owned proof port");
  const browser = await chromium.launch();
  const log = new EventLog(false);
  try {
    const generation = state.generations[0];
    generation.gated = await gatePopulation(
      browser,
      target,
      config,
      generation.candidates,
      generation.controlSpec,
      log,
      resolve(out, "g1"),
    );
    generation.passed = generation.gated.filter(
      (g: { passed: boolean }) => g.passed,
    );
    generation.rejected = generation.gated.filter(
      (g: { passed: boolean }) => !g.passed,
    );
    state.phase = "idle";
    state.events = log.events;
    state.evolution.regatedAt = new Date().toISOString();
    state.evolution.regatedWithoutLlmCalls = true;
    writeFileSync(
      resolve(out, "run-state.json"),
      JSON.stringify(state, null, 2),
    );
  } finally {
    await browser.close();
    await site.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
