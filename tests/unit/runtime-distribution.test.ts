import { it, expect } from "vitest";
import { readFileSync, existsSync, mkdtempSync, rmSync, realpathSync } from "node:fs";
import { join, resolve, dirname, relative } from "node:path";
import { tmpdir } from "node:os";
import ts from "typescript";
import type { Page, BrowserContext } from "@playwright/test";
import { RUNTIME_MODULES } from "../../shared/runtime-modules.ts";
import { resolveRuntimePath } from "../../shared/runtime-static.ts";
import { exportApproved } from "../../fixer/export.ts";
import { digest } from "../../fixer/writer.ts";
import { installRuntime as auditRuntime } from "../../fixer/runtime.ts";
import { installRuntime as evolutionRuntime } from "../../orchestrator/src/evolution/surface.ts";
import { buildPassport } from "../../passport/build.mjs";
import { serveDir } from "../../selfhost/src/static-server.ts";
import { handleRequest } from "../../edge/lib/handler.js";
import { mockEnv } from "./edge-test-helpers.ts";
import type { SiteResult } from "../../fixer/types.ts";

/** Walk syntax rather than a known-name fixture: a new missing static/dynamic import fails. */
function imports(entry: string, seen = new Set<string>()) {
  const path = resolve(entry);
  if (seen.has(path)) return seen;
  expect(existsSync(path), `Missing transitive runtime import ${path}`).toBe(true);
  seen.add(path);
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  function dependency(value: ts.Expression | undefined) {
    if (!value) return;
    if (!ts.isStringLiteral(value)) throw new Error(`Computed runtime import cannot be packaged: ${path}`);
    if (!value.text.startsWith(".")) throw new Error(`Browser runtime has an unbundled external import: ${value.text}`);
    imports(resolve(dirname(path), value.text), seen);
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) dependency(node.moduleSpecifier);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) dependency(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return seen;
}
it("ships every transitive runtime import through every distribution path", async () => {
  const root = process.cwd(), runtime = join(root, "runtime");
  const required = [...imports(join(runtime, "runtime.js"))].map(path => relative(runtime, path));
  for (const file of required) expect(RUNTIME_MODULES, `Runtime distribution manifest omits ${file}`).toContain(file);
  const temp = mkdtempSync(join(tmpdir(), "lift-runtime-bundles-"));
  const server = await serveDir(root, 0);
  try {
    const spec = { id: "distribution", version: 0 as const, ops: [] };
    exportApproved({ spec, gate: { passed: true, reasons: [] }, finalUrl: "https://example.test/", metrics: { new_violations_introduced: 0 } } as unknown as SiteResult,
      { specDigest: digest(spec), url: "https://example.test/", approvedAt: new Date().toISOString(), flag: "test", rollout: 1 }, temp);
    for (const folder of ["plain-runtime", "shopify-assets", "wordpress/lift-approved/assets"])
      expect([...imports(join(temp, folder, "approved.js"))].length).toBeGreaterThanOrEqual(required.length + 1);

    const packaged = await buildPassport(join(temp, "passport"));
    const manifest = JSON.parse(readFileSync(join(packaged.outdir, "manifest.json"), "utf8"));
    expect(manifest.content_scripts).toContainEqual(expect.objectContaining({ world: "MAIN", run_at: "document_start", js: ["activation-observer.js"] }));
    for (const entry of manifest.content_scripts.flatMap((script: { js: string[] }) => script.js)) imports(join(packaged.outdir, entry));
    const bundled = new Set(Object.keys(packaged.metafile.inputs).map(path => resolve(path)));
    for (const dependency of new Set([...imports(join(runtime, "runtime.js")), ...imports(join(runtime, "l3-responses.js"))]))
      expect(bundled.has(dependency), `Passport did not bundle ${dependency}`).toBe(true);

    // These are the real routing callbacks, exercised without extra browsers.
    for (const install of [auditRuntime, evolutionRuntime]) {
      let handler: any;
      const fake = { addInitScript: async () => {}, route: async (_pattern: string, callback: unknown) => { handler = callback; } };
      await (install as (surface: BrowserContext | Page) => Promise<void>)(fake as unknown as BrowserContext);
      for (const file of required) {
        let served = "";
        await handler({ request: () => ({ url: () => `http://surface.test/${install === auditRuntime ? "__lift_audit_runtime" : "__lift-evolution-runtime"}/${file}` }),
          fulfill: async (value: { body: string }) => { served = value.body; }, abort: () => { throw new Error(`Route omitted ${file}`); } });
        expect(served).toBe(readFileSync(join(runtime, file), "utf8"));
      }
    }
    expect(realpathSync(join(root, "edge/runtime-assets"))).toBe(realpathSync(runtime));
    for (const file of required) {
      const body = readFileSync(join(runtime, file), "utf8");
      expect(resolveRuntimePath(`/runtime/${file}`, root)).toBe(join(runtime, file));
      // Selfhost static serving; skill/local origin serving uses the same entire runtime directory.
      expect(await (await fetch(`${server.url}/runtime/${file}`)).text()).toBe(body);
      const env = mockEnv({ ASSETS: { fetch: async (request: Request) => new Response(readFileSync(join(runtime, new URL(request.url).pathname.slice(1))), { headers: { "Content-Type": "text/javascript" } }) } });
      expect(await (await handleRequest(new Request(`http://edge.test/__lift/runtime/${file}`), env)).text()).toBe(body);
    }
    expect(readFileSync(join(root, "scripts/serve-site.ts"), "utf8")).toContain("resolveRuntimePath");
    expect(readFileSync(join(root, "scripts/skill-run.ts"), "utf8")).toContain("scripts/serve-site.ts");
  } finally { await server.close(); rmSync(temp, { recursive: true, force: true }); }
}, 20000);
