import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { validateReach } from "../../runtime/reach-schema.js";
import { parsePatchSpec } from "../../shared/patch-spec.ts";
import { hash } from "./model.ts";
/** Attach audited reach content to an optional, already-guarded patch spec.
 * Existing runtime still parses/applies its own operations; reach gets a separate gate. */
export async function attachReach(
  file: string,
  out: string,
  baseFile?: string,
) {
  const reach = JSON.parse(readFileSync(file, "utf8"));
  if (!(await validateReach(reach)))
    throw Error("Reach gate/digest is invalid");
  let base: any = {
    version: 0,
    ops: [],
    scope: { pathname: reach.pathname, search: reach.search },
    id: "reach-" + hash(reach).slice(0, 20),
  };
  if (baseFile) {
    const original = JSON.parse(readFileSync(baseFile, "utf8"));
    const parsed = parsePatchSpec(original);
    if (!parsed.ok) throw Error(parsed.error);
    base = parsed.spec;
    if (
      !base.scope ||
      base.scope.pathname !== reach.pathname ||
      base.scope.search !== reach.search
    )
      throw Error("Base scope does not match reach");
    base.id = "reach-" + hash({ base, reach }).slice(0, 20);
  }
  const dir = resolve(out);
  mkdirSync(dir, { recursive: true });
  const spec = { ...base, reach };
  writeFileSync(join(dir, "spec.json"), JSON.stringify(spec, null, 2));
  return spec;
}
