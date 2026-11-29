import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config as dotenv } from "dotenv";
import { homedir } from "node:os";
import { runPanel } from "./index.ts";
import type { SuccessPredicate } from "./types.ts";
dotenv({ path: resolve(homedir(), ".config/lift/lift.env") });
const args = process.argv.slice(2);
function arg(name: string) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}
try {
  const url = arg("url"),
    description = arg("task");
  const success: SuccessPredicate | undefined = arg("success-url")
    ? { kind: "url", includes: arg("success-url")! }
    : arg("success-text")
      ? { kind: "text", includes: arg("success-text")! }
      : arg("success-ax")
        ? {
            kind: "accessibility",
            name: arg("success-ax")!,
            role: arg("success-role"),
          }
        : undefined;
  if (!url || !description || !success)
    throw new Error(
      "Usage: npm run panel -- --url URL --task DESCRIPTION --success-url SUBSTRING | --success-text TEXT | --success-ax NAME [--success-role ROLE] [--seed N] [--out DIR] [--config JSON] [--patch MODULE]",
    );
  const patch = arg("patch")
    ? await import(pathToFileURL(resolve(arg("patch")!)).href)
    : undefined;
  const report = await runPanel({
    url,
    task: {
      description,
      success,
      allowMutations: args.includes("--allow-mutations"),
    },
    seed: Number(arg("seed") ?? 12),
    outputDir: arg("out"),
    config: arg("config")
      ? JSON.parse(await readFile(arg("config")!, "utf8"))
      : undefined,
    variant: patch
      ? { id: patch.id ?? "patched", apply: patch.apply }
      : undefined,
  });
  process.stdout.write(`${JSON.stringify(report)}\n`);
} catch (e) {
  process.stderr.write(`${e instanceof Error ? e.message : "Panel failed"}\n`);
  process.exitCode = 1;
}
