import { config as loadEnv } from "dotenv";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { useSelfhostEnvironment } from "../config.ts";
import { loadEvolutionConfig, loadTargets } from "./config.ts";
import { stripSecretsFromText } from "../secrets.ts";
import { runEvolution } from "./engine.ts";

function value(name: string): string {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`${name} is required`);
  return process.argv[i + 1];
}
async function main() {
  // Re-read for every invocation: credentials can be provisioned after checkout.
  loadEnv({
    path: resolve(homedir(), ".config/lift/lift.env"),
    override: true,
  });
  const config = loadEvolutionConfig(value("--config"));
  if (
    process.argv.includes("--selfhost") ||
    !(
      process.env.FLAGSMITH_ADMIN_API_TOKEN &&
      process.env.FLAGSMITH_ENVIRONMENT_KEY &&
      process.env.FLAGSMITH_PROJECT_ID
    )
  )
    useSelfhostEnvironment();
  const targets = loadTargets(value("--targets"));
  const originalWrite = process.stdout.write.bind(process.stdout);
  // stdout is a single JSON score; progress is on stderr (also in the persisted timeline).
  process.stdout.write = ((chunk: unknown, ...args: unknown[]) =>
    process.stderr.write(
      chunk as string,
      ...(args as []),
    )) as typeof process.stdout.write;
  try {
    const results = [];
    const root =
      process.env.LIFT_ORCH_STATE_DIR || resolve("orchestrator/data/evolution");
    for (let i = 0; i < targets.length; i++) {
      process.env.LIFT_ORCH_STATE_DIR = resolve(root, `target-${i + 1}`);
      const screenshots = process.argv.includes("--screenshots")
        ? resolve(value("--screenshots"), `target-${i + 1}`)
        : undefined;
      const run = await runEvolution(config, targets[i], {
        screenshots,
        noUi: process.argv.includes("--no-ui"),
        resumeState: process.argv.includes("--resume")
          ? value("--resume")
          : undefined,
      });
      results.push({ score: run.score, metrics: run.metrics });
    }
    originalWrite(
      `${JSON.stringify(results.length === 1 ? results[0] : { score: results.every((r) => r.score != null) ? results.reduce((n, r) => n + r.score!, 0) / results.length : null, targets: results })}\n`,
    );
  } finally {
    process.stdout.write = originalWrite;
  }
}
main().catch((err) => {
  process.stderr.write(
    `Evolution failed: ${stripSecretsFromText(err instanceof Error ? err.message : String(err))}\n`,
  );
  process.exitCode = 1;
});
