import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { config, score } from "./stats.ts";
import type { Counts, Scorecard } from "./types.ts";
const { values: v } = parseArgs({
  options: { config: { type: "string" }, targets: { type: "string" } },
});
if (!v.targets) throw new Error("--targets FILE required");
const c = config(v.config ? JSON.parse(await readFile(v.config, "utf8")) : {});
const targets = JSON.parse(await readFile(v.targets, "utf8")) as Array<{
  need: Scorecard["need"];
  counts: Record<string, Counts>;
  expectedWinner: string | null;
}>;
let correct = 0;
for (const target of targets) {
  const result = score(target.need, target.counts, c);
  if (result.decision.variant === target.expectedWinner) correct++;
}
console.log(
  JSON.stringify({
    label: "SIMULATED",
    score: targets.length ? correct / targets.length : 0,
    metrics: { cases: targets.length, correct },
    scope:
      "Bayesian decision calibration on supplied counts; not browser or human completion",
  }),
);
