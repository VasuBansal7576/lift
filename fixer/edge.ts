import { specHash } from "../edge/lib/native.js";
import { validateNativeFiles } from "../edge/put-native.ts";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT } from "./config.ts";
import type { SiteResult } from "./types.ts";
import { OwnerFlag } from "./flags.ts";
export async function prepareEdge(r: SiteResult, dir: string, port = 4141) {
  if (!r.gate.passed)
    throw new Error("Unsafe spec cannot be prepared for traffic");
  if (r.native) {
    const n = r.native.directory;
    const validated = await validateNativeFiles(
      join(n, "native-bundle.json"),
      join(n, "native-spec.json"),
      join(n, "native-source.html"),
    );
    if (
      validated.spec.id !== r.spec.id ||
      validated.bundle.specDigest !== r.native.specDigest ||
      validated.bundle.specDigest !== (await specHash(r.spec))
    )
      throw new Error("Native artifact differs from approved result");
  }
  const flag = new OwnerFlag(r.finalUrl, r.spec.id);
  await flag.ensure();
  const c = flag.publicConfig;
  const out = resolve(dir);
  mkdirSync(out, { recursive: true });
  // One fixed configured origin, never a request-controlled open proxy. Existing Worker handles all injection.
  const config = `name = "lift-s2-local"\nmain = ${JSON.stringify(join(ROOT, "edge/worker.js"))}\ncompatibility_date = "2025-11-27"\nworkers_dev = false\n[dev]\nip = "127.0.0.1"\nport = ${port}\n[vars]\nORIGIN = ${JSON.stringify(new URL(r.finalUrl).origin)}\nFLAGSMITH_API_URL = ${JSON.stringify(c.apiUrl)}\nFLAGSMITH_FLAG_NAME = ${JSON.stringify(c.flagName)}\nFLAGSMITH_EVAL_TIMEOUT_MS = "1000"\n${r.native ? 'LIFT_NATIVE_REWRITE = "true"\n' : ""}[[kv_namespaces]]\nbinding = "SPECS"\nid = "00000000000000000000000000000002"\n[assets]\ndirectory = ${JSON.stringify(join(ROOT, "runtime"))}\nbinding = "ASSETS"\nrun_worker_first = true\nhtml_handling = "none"\nnot_found_handling = "none"\n`;
  writeFileSync(join(out, "wrangler.toml"), config);
  writeFileSync(
    join(out, ".dev.vars"),
    `FLAGSMITH_ENVIRONMENT_KEY=${c.environmentKey}\n`,
    { mode: 0o600 },
  );
  writeFileSync(join(out, "spec.json"), JSON.stringify(r.spec, null, 2));
  const commands = [
    `npx wrangler kv key put ${r.spec.id} --path ${join(out, "spec.json")} --binding SPECS --local --config ${join(out, "wrangler.toml")} --persist-to ${join(out, "state")}`,
    `npx wrangler dev --config ${join(out, "wrangler.toml")} --persist-to ${join(out, "state")}`,
  ];
  if (r.native) {
    for (const file of [
      "native-bundle.json",
      "native-spec.json",
      "native-source.html",
    ])
      copyFileSync(join(r.native.directory, file), join(out, file));
    commands.splice(
      1,
      0,
      `npx tsx ${join(ROOT, "edge/put-native.ts")} --bundle ${join(out, "native-bundle.json")} --spec ${join(out, "native-spec.json")} --source ${join(out, "native-source.html")} --config ${join(out, "wrangler.toml")} --persist-to ${join(out, "state")}`,
    );
  }
  writeFileSync(
    join(out, "README.txt"),
    `LOCAL ONLY. Run commands as argv or quote paths containing spaces.\n${commands.join("\n")}\nOpen http://127.0.0.1:${port}${new URL(r.finalUrl).pathname}${new URL(r.finalUrl).search}\nFlag ${c.flagName} starts at 0%. Approve from the owner report. Absolute-origin asset links may bypass the local proxy; CSP and anti-proxy sites may fail open. This is not a universal rehosting service.\n`,
  );
  return { dir: out, flag: c.flagName, commands };
}
