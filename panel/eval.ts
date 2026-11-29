import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { homedir } from "node:os";
import { config as dotenv } from "dotenv";
import { runPanel } from "./index.ts";
import type { RunPanelInput } from "./types.ts";
dotenv({ path: resolve(homedir(), ".config/lift/lift.env") });
const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
try {
  if (!arg("targets")) throw new Error("--targets JSON required");
  const targets = JSON.parse(
    await readFile(arg("targets")!, "utf8"),
  ) as RunPanelInput[];
  if (!Array.isArray(targets) || !targets.length)
    throw new Error("Targets must be a nonempty array");
  const config = arg("config")
    ? JSON.parse(await readFile(arg("config")!, "utf8"))
    : undefined;
  const results = [];
  for (const [i, target] of targets.entries())
    results.push(
      await runPanel({
        ...target,
        ...(config ? { config } : {}),
        outputDir: `${arg("out") ?? "/tmp/lift-panel-eval"}/${i}`,
      }),
    );
  const attempts = results.flatMap((r) => (r.after ?? r.before).results);
  const unavailable = attempts.filter(
    (r) =>
      r.error ||
      (r.rates && !r.rates.complete) ||
      (!r.rates && !r.completion && r.exploration?.status === "budget"),
  );
  process.stdout.write(
    JSON.stringify({
      label: "SIMULATED",
      score: unavailable.length
        ? null
        : attempts.reduce(
            (n, r) => n + (r.rates?.completionRate ?? Number(r.completion)),
            0,
          ) / attempts.length,
      metrics: {
        personas: attempts.length,
        stochasticSamples: attempts.reduce(
          (n, r) => n + (r.rates?.total ?? 0),
          0,
        ),
        meanPersonaWallTimeMs:
          attempts.reduce((n, r) => n + r.timeMs, 0) / attempts.length,
        unavailable: unavailable.length,
      },
      reports: results.map((r) => r.jsonPath),
    }) + "\n",
  );
} catch (e) {
  process.stderr.write(
    (e instanceof Error ? e.message : "Panel eval failed") + "\n",
  );
  process.exitCode = 1;
}
