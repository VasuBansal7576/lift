import { RUNTIME_MODULES } from "../shared/runtime-modules.ts";
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import type { PatchSpec } from "../shared/patch-spec.ts";
const prefix = "/__lift_audit_runtime/";
export async function installRuntime(context: BrowserContext) {
  // tsx/esbuild preserves function names with this helper inside serialized callbacks.
  // The helper is audit transport only, never part of a generated spec or Worker injection.
  await context.addInitScript("globalThis.__name = (fn) => fn;");
  await context.addInitScript({ path: new URL("../runtime/activation-observer.js", import.meta.url).pathname });
  await context.route("**" + prefix + "*", async (route) => {
    const file = new URL(route.request().url()).pathname.slice(prefix.length);
    if (!RUNTIME_MODULES.includes(file))
      return route.abort();
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: readFileSync(
        new URL("../runtime/" + file, import.meta.url),
        "utf8",
      ),
    });
  });
}
export async function applyRuntime(
  page: Page,
  spec: PatchSpec,
  options: { trial?: boolean } = {},
): Promise<{ ok: boolean; error?: string; ops: unknown[] }> {
  // Playwright's audit context may bypass CSP; the Worker separately honours CSP and fails open.
  const payload = JSON.stringify({
    spec,
    prefix,
    trial: options.trial === true,
  });
  return page.evaluate(`(async () => {
    const {spec,prefix,trial} = ${payload};
    const mod = await import(new URL(prefix+'runtime.js',location.origin).href);
    const result = mod.applyPatchSpec(spec);
    if (trial) result.undo?.();
    return result;
  })()`);
}
