import { describe, it, expect } from "vitest";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { nativeWorkerHarness } from "../../scripts/s11/worker-harness.ts";
import { loadConfig } from "../../fixer/config.ts";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import {
  prepareNative,
  nativeTransformer,
  makeNativePlan,
} from "../../fixer/native.ts";
import {
  validateNativeBundle,
  sha256,
  canonical,
  specHash,
} from "../../edge/lib/native.js";
import type { PatchSpec } from "../../shared/patch-spec.ts";
const html =
  '<!doctype html><html lang="en"><head><title>Independent native test</title><style>body{font:18px system-ui;background:#fff;color:#172638;padding:32px}input{height:44px;width:250px}button{width:100px;height:44px}</style></head><body><main><h1>News updates</h1><p id="notice" style="color:#aaa;background:#fff">We send occasional updates.</p><p>Email address</p><input id="mail"><p>Continue to details</p><button id="continue"></button><h2>Details</h2></main></body></html>';
describe("edge native declarative gate", () => {
  it("runs real HTMLRewriter, preserves guarded semantics, and verifies names/colors with page JS disabled", async () => {
    const server = createServer((req, res) => {
      if (req.url === "/robots.txt") return res.end("User-agent: *\nAllow: /");
      res.setHeader("Content-Type", "text/html");
      res.end(html);
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`,
      dir = mkdtempSync(join(tmpdir(), "lift-native-test-"));
    const c = loadConfig();
    Object.assign(c, {
      allowLocal: true,
      settleMs: 30,
      stepMs: 0,
      keyboardSteps: 5,
    });
    c.gemini.enabled = false;
    c.vision.local.enabled = false;
    c.fingerprints.path = join(dir, "library.json");
    try {
      const result = await evaluateUrl(
        origin + "/",
        c,
        join(dir, "scan"),
        undefined,
        { record: false },
      );
      expect(result.gate.passed).toBe(true);
      const proof = await prepareNative(result, c, join(dir, "native"));
      expect(proof.bundle.gate?.passed).toBe(true);
      expect(proof.metrics.nativeOps).toBeGreaterThanOrEqual(3);
      expect(proof.metrics.clientOps).toBe(0);
      expect(
        readFileSync(join(dir, "native", "native-js-disabled.png")).length,
      ).toBeGreaterThan(1000);
      const harness = await nativeWorkerHarness({
        html,
        bundle: proof.bundle,
        spec: result.spec,
      });
      try {
        const fixed = await harness.fetch();
        const fixedHtml = await fixed.text();
        expect(fixed.headers.get("x-lift-native")).toBe("declarative");
        expect(fixedHtml).toContain('aria-label="Email address"');
        expect(fixedHtml).not.toContain("/__lift/");
        expect(fixed.headers.get("cache-control")).toContain("no-store");
        harness.select(null);
        const control = await harness.fetch();
        expect(await control.text()).toBe(html);
        expect(control.headers.get("x-lift-native")).toBe("control");
        harness.select(result.spec.id);
        harness.source(html + "<!-- changed source -->");
        const stale = await harness.fetch();
        expect(await stale.text()).toBe(html + "<!-- changed source -->");
        expect(stale.headers.get("server-timing")).toContain(
          "native-input-changed",
        );
        harness.source(html);
        harness.unavailable(true);
        const down = await harness.fetch();
        expect(await down.text()).toBe(html);
        expect(harness.flagRequests).toBeGreaterThanOrEqual(4);
      } finally {
        await harness.close();
      }

      await expect(
        validateNativeBundle(
          proof.bundle,
          result.spec,
          origin + "/",
          html,
          true,
        ),
      ).resolves.toMatchObject({ id: result.spec.id });
      await expect(
        validateNativeBundle(
          proof.bundle,
          result.spec,
          origin + "/",
          html + "changed",
          true,
        ),
      ).rejects.toThrow("native-input-changed");
      await expect(
        validateNativeBundle(
          { ...proof.bundle, gate: { ...proof.bundle.gate!, passed: false } },
          result.spec,
          origin + "/",
          html,
          true,
        ),
      ).rejects.toThrow("native-gate");
    } finally {
      await new Promise<void>((ok) => server.close(() => ok()));
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);
  it("rejects dynamic CSS and changed scopes rather than removing the runtime guard", async () => {
    const browser = await chromium.launch();
    let worker: Awaited<ReturnType<typeof nativeTransformer>> | undefined;
    try {
      worker = await nativeTransformer();
      const context = await browser.newContext(),
        page = await context.newPage();
      await page.setContent(html);
      const spec: PatchSpec = {
        id: "native-guard",
        version: 0,
        ops: [
          {
            op: "injectCSS",
            rules: [
              {
                selector: { id: "notice" },
                declarations: [
                  { property: "color", value: "#747474", important: true },
                ],
              },
            ],
          },
        ],
      };
      const bundle = await makeNativePlan(
        page,
        spec,
        html,
        "https://source.invalid/",
      );
      await expect(
        worker.transform(html, bundle, spec, "https://other.invalid/"),
      ).rejects.toThrow("native-scope");
      const dynamic = html.replace(
        "</head>",
        "<script>setTimeout(()=>{},0)</script></head>",
      );
      const changed = {
        ...bundle,
        htmlDigest: await sha256(dynamic),
        staticDocument: true,
      };
      await expect(
        worker.transform(dynamic, changed, spec, "https://source.invalid/"),
      ).rejects.toThrow("native-css-dynamic-document");
      await expect(
        worker.transform(
          html,
          { ...bundle, csp: "style-src 'none'" },
          spec,
          "https://source.invalid/",
        ),
      ).rejects.toThrow("native-css-policy");
    } finally {
      await browser.close();
      await worker?.close();
    }
  }, 60000);
});
