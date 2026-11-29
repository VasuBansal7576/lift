import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parsePatchSpec } from "../shared/patch-spec.ts";
import { validateNativeBundle } from "./lib/native.js";
export async function validateNativeFiles(
  bundleFile: string,
  specFile: string,
  sourceFile: string,
) {
  if (statSync(bundleFile).size > 262144)
    throw new Error("Native bundle exceeds 256KB budget");
  const bundle = JSON.parse(readFileSync(bundleFile, "utf8"));
  const parsed = parsePatchSpec(JSON.parse(readFileSync(specFile, "utf8")));
  if (!parsed.ok) throw new Error(parsed.error);
  const spec = {
    ...parsed.spec,
    ops: parsed.spec.ops.map((op) => {
      if (op.op !== "injectCSS") return op;
      const { css, ...rest } = op;
      return rest;
    }),
  };
  const html = readFileSync(sourceFile, "utf8"),
    url = new URL(bundle.pathname + bundle.search, bundle.origin).href;
  await validateNativeBundle(bundle, spec, url, html, true, bundle.csp);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(parsed.spec.id))
    throw new Error("Invalid native spec id");
  return { bundle, spec };
}
export function nativePutArgs(
  id: string,
  bundleFile: string,
  config: string,
  persist: string,
) {
  return [
    "wrangler",
    "kv",
    "key",
    "put",
    "native:" + id,
    "--path",
    resolve(bundleFile),
    "--binding",
    "SPECS",
    "--local",
    "--config",
    resolve(config),
    "--persist-to",
    resolve(persist),
    "--preview",
    "false",
  ];
}
async function main() {
  const args = process.argv.slice(2),
    arg = (name: string, def?: string) => {
      const i = args.indexOf(name);
      return i >= 0 ? args[i + 1] : def;
    };
  const bundleFile = arg("--bundle"),
    specFile = arg("--spec"),
    sourceFile = arg("--source");
  if (!bundleFile || !specFile || !sourceFile)
    throw new Error("Required: --bundle --spec --source; upload is local only");
  const { spec } = await validateNativeFiles(bundleFile, specFile, sourceFile);
  if (args.includes("--validate-only")) {
    console.log(JSON.stringify({ valid: true, specId: spec.id }));
    return;
  }
  const result = spawnSync(
    "npx",
    nativePutArgs(
      spec.id,
      bundleFile,
      arg("--config", "edge/wrangler.toml")!,
      arg("--persist-to", "edge/.wrangler/state")!,
    ),
    { stdio: "inherit" },
  );
  process.exitCode = result.status ?? 1;
}
if (
  process.argv[1] &&
  import.meta.url === new URL("file://" + resolve(process.argv[1])).href
)
  main().catch(() => {
    console.error(
      "Native bundle validation/upload failed; no public deploy performed",
    );
    process.exitCode = 1;
  });
