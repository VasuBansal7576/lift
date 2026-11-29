// Hindi meaning-gate evaluation. Prints one JSON object: {"score", "metrics"}.
// Usage: tsx scripts/h3-hindi-eval.ts --targets <passages.json> [--config <hindi.config.json>]
//        [--range 0:8] [--out <dir>]
// Requires GEMINI_API_KEY in the environment (load ~/.config/lift/lift.env in the shell).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { runPassage, type Passage, type PassageResult } from "../fixer/reach/hindi-pipeline.ts";
import type { HindiConfig } from "../fixer/reach/hindi-llm.ts";

const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
};

const targetsFile = arg("--targets");
if (!targetsFile) throw Error("--targets <passages.json> required");
const configFile = new URL("../fixer/reach/hindi.config.json", import.meta.url);
const c: HindiConfig = {
  ...JSON.parse(readFileSync(configFile, "utf8")),
  ...(arg("--config") ? JSON.parse(readFileSync(arg("--config")!, "utf8")) : {}),
};
const passages: Passage[] = JSON.parse(readFileSync(targetsFile, "utf8"));
const [from, to] = (arg("--range", `0:${passages.length}`) as string)
  .split(":")
  .map(Number);
const outDir = arg("--out");
if (outDir) mkdirSync(outDir, { recursive: true });

const results: PassageResult[] = [];
for (const p of passages.slice(from, to)) {
  const r = await runPassage(p, c);
  results.push(r);
  if (outDir) writeFileSync(join(outDir, `${p.id}.json`), JSON.stringify(r, null, 2) + "\n");
  console.error(
    `${p.id}: ${r.unevaluated ? "UNEVALUATED " + r.unevaluated : `gate=${r.gate?.pass} judge=${r.judge?.score} audit=${r.audit?.missing.length}`}`,
  );
}

const evaluated = results.filter((r) => !r.unevaluated);
const passes = results.filter((r) => r.gatePass).length;
const leaks = results.filter((r) => r.leak).length;
const reasons: Record<string, number> = {};
for (const r of results)
  for (const h of r.gate?.hardFails || []) reasons[h.kind] = (reasons[h.kind] || 0) + 1;
const judgeDist: Record<string, number> = {};
for (const r of evaluated) if (r.judge) judgeDist[r.judge.score] = (judgeDist[r.judge.score] || 0) + 1;

console.log(
  JSON.stringify({
    score: results.length ? +((100 * passes) / results.length).toFixed(1) : 0,
    metrics: {
      passages: results.length,
      passes,
      passRate: results.length ? +(passes / results.length).toFixed(3) : 0,
      leaksPastGate: leaks,
      unevaluated: results.length - evaluated.length,
      hardFailCounts: reasons,
      judgeDistribution: judgeDist,
      models: c.roles,
      minJudgeScore: c.minJudgeScore,
    },
  }),
);
