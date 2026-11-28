import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { prepareReach } from "../fixer/reach/prepare.ts";
import { targetUrls } from "../fixer/reach/index.ts";
const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const targets = arg("--targets");
if (!targets) throw Error("--targets file required");
const metrics = [];
let failures = 0;
for (const [i, url] of targetUrls(targets).entries()) {
  try {
    const r = await prepareReach(
      url,
      `artifacts/reach-eval/${i}`,
      arg("--config"),
    );
    metrics.push(
      ...r.metrics.map((m) => ({
        url,
        before: m.before,
        after: m.after,
        cached: m.cached,
        model: m.provider,
      })),
    );
  } catch {
    failures++;
  }
}
const score = metrics.length
  ? metrics.reduce(
      (n, m) =>
        n +
        Math.max(
          -100,
          Math.min(100, m.after.fleschApprox - m.before.fleschApprox),
        ),
      0,
    ) /
      metrics.length -
    100 * failures
  : -100 * failures;
console.log(
  JSON.stringify({
    score,
    metrics: {
      blocks: metrics,
      failures,
      semanticAccuracy: "unmeasured; human bilingual review required",
    },
  }),
);
