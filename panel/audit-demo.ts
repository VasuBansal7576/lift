import { readFile, writeFile } from "node:fs/promises";
import { runPanel } from "./index.ts";
const report = await runPanel({
  url: "http://127.0.0.1:4340/checkout/",
  personas: ["keyboard", "blind"],
  task: {
    description: "Open cart and reach checkout",
    success: { kind: "accessibility", role: "heading", name: "Checkout" },
  },
  seed: 12,
  outputDir: "/Users/vasu/Desktop/lift-ops/proofs/s12/demo-audit",
});
const results = [];
for (const r of report.before.results) {
  const trace = JSON.parse(await readFile(r.tracePath, "utf8"));
  results.push({
    persona: r.persona,
    completion: r.completion,
    tracePath: r.tracePath,
    videoPath: r.videoPath,
    actions: trace.trace.map(
      (t: {
        action: unknown;
        auditAfter: unknown;
        observation: unknown;
        actionError?: string;
      }) => ({
        action: t.action,
        auditAfter: t.auditAfter,
        observation: t.observation,
        error: t.actionError,
      }),
    ),
  });
}
await writeFile(
  "/Users/vasu/Desktop/lift-ops/proofs/s12/demo-audit/audit.json",
  JSON.stringify(results, null, 2),
);
console.log(JSON.stringify(results));
