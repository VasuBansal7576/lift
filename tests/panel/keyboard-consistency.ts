import { writeFile, mkdir, readFile } from "node:fs/promises";
import { runPanel } from "../../panel/index.ts";
import type { PanelReport } from "../../panel/types.ts";
const out =
  process.argv[2] ??
  "/Users/vasu/Desktop/lift-ops/proofs/s12/keyboard-consistency";
await mkdir(out, { recursive: true });
const rows = [];
let deferred = false;
for (let seed = 100; seed < 110; seed++) {
  let report: PanelReport | undefined;
  try {
    const saved = JSON.parse(
      await readFile(`${out}/${seed}/panel.json`, "utf8"),
    ) as PanelReport;
    if (
      saved.seed === seed &&
      saved.config.maxStates === 20 &&
      saved.before.results[0].exploration
    )
      report = saved;
  } catch {}
  const source = report ? "saved existing attempt" : "new attempt";
  if (!report)
    try {
      report = await runPanel({
        url: "http://127.0.0.1:4340/checkout/",
        task: {
          description: "Open cart and reach checkout",
          success: { kind: "accessibility", role: "heading", name: "Checkout" },
        },
        personas: ["keyboard"],
        recordVideo: false,
        seed,
        outputDir: `${out}/${seed}`,
        config: { maxSteps: 30, maxStates: 20, maxTimeMs: 45000 },
      });
    } catch (e) {
      if (e instanceof Error && /load|deferred/i.test(e.message)) {
        deferred = true;
        break;
      }
      throw e;
    }
  const trace = JSON.parse(
    await readFile(report.before.results[0].tracePath, "utf8"),
  );
  const rankings = trace.trace
    .filter((r: { phase?: string }) => r.phase === "state")
    .map(
      (r: { ranking?: { source?: string; reason?: string } }) =>
        r.ranking ?? {},
    );
  const r = report.before.results[0];
  const row = {
    seed,
    source,
    completion: r.completion,
    steps: r.steps,
    exploration: r.exploration,
    planner: r.planner,
    ranker: {
      llm: rankings.filter((r: { source?: string }) => r.source === "llm")
        .length,
      heuristic: rankings.filter(
        (r: { source?: string }) => r.source === "heuristic",
      ).length,
      loadFallback: rankings.some((r: { reason?: string }) =>
        /machine.load|load envelope/i.test(r.reason ?? ""),
      ),
    },
    tracePath: r.tracePath,
    videoPath: r.videoPath,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
const result = {
  label: "SIMULATED",
  planned: 10,
  deferred,
  completed: rows.filter((r) => r.completion).length,
  total: rows.length,
  rows,
};
await writeFile(`${out}/summary.json`, JSON.stringify(result, null, 2));
process.exitCode = deferred ? 75 : result.completed === 10 ? 0 : 1;
