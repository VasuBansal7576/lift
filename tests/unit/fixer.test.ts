import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { parsePatchSpec } from "../../shared/patch-spec.ts";
import { chromium, type Browser } from "@playwright/test";
import { loadConfig } from "../../fixer/config.ts";
import {
  privateAddress,
  validateUrl,
  CrawlPolicy,
} from "../../fixer/policy.ts";
import {
  descriptiveWords,
  imageName,
  improveContrast,
} from "../../fixer/writer.ts";
import { contrastRatio, cssColorToRgb } from "../../runtime/css-typed.js";
import { evaluateUrl, newViolations } from "../../fixer/evaluate.ts";
import { installRuntime, applyRuntime } from "../../fixer/runtime.ts";
import { approvedSpec, nativeHtml } from "../../fixer/export.ts";
import { captureImage } from "../../fixer/image-capture.ts";
import { recheck } from "../../fixer/recheck.ts";
import { renderReport } from "../../fixer/report.ts";
import type { SiteResult } from "../../fixer/types.ts";
import { digest } from "../../fixer/writer.ts";
const html =
  '<!doctype html><html><head><title>Independent sample</title><meta http-equiv="content-language" content="en"><style>.muted{color:#aaa;background:#fff}.hover-panel{display:none}.menu:hover .hover-panel{display:block}#control{outline:none}</style></head><body><main><h1>Local sample</h1><p class="muted">Please read this important message</p><p style="color:#aaa;background:#fff">Classless contrast text</p><img src="/blue-scarf.png" width="40" height="40"><img src="/spacer.png" width="2" height="2"><a href="/shipping-policy"></a><p>Email address</p><input type="text"><select><option>Choose category</option><option>Books</option></select><button id="control" title="Open account"></button><div role="button" id="role-control">Show details</div><div class="menu" tabindex="0">More<div class="hover-panel"><a href="#details">Details</a></div></div><section id="details"><h2>Details</h2></section><script>fetch("/write",{method:"POST"});</script></main></body></html>';
let server: Server,
  browser: Browser,
  origin: string,
  dir: string,
  result: SiteResult;
let writes = 0;
let tall = false;
const config = {
  ...loadConfig(),
  allowLocal: true,
  fingerprints: {...loadConfig().fingerprints,enabled:false,learn:false},
  settleMs: 30,
  stepMs: 0,
  keyboardSteps: 8,
  gemini: { ...loadConfig().gemini, enabled: false },
  vision: {
    ...loadConfig().vision,
    local: { ...loadConfig().vision.local, enabled: false },
  },
};
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method === "POST") writes++;
    if (req.url === "/robots.txt") {
      res.end("User-agent: *\nDisallow: /private\n");
      return;
    }
    if (req.url?.endsWith(".png")) {
      const png = new PNG({ width: 32, height: 32 });
      png.data.fill(255);
      res.setHeader("Content-Type", "image/png");
      res.end(PNG.sync.write(png));
      return;
    }
    res.setHeader("Content-Type", "text/html");
    res.end(
      tall
        ? html.replace("</style>", "main{padding-top:1200px}</style>")
        : html,
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  browser = await chromium.launch();
  dir = mkdtempSync(join(tmpdir(), "lift-fixer-test-"));
  result = await evaluateUrl(origin, config, dir, browser);
}, 30000);
afterAll(async () => {
  await browser?.close();
  server?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
describe("Any URL audit and guarded repairs", () => {
  it("uses observed context, repairs missing language and labels without writing to the origin", () => {
    expect(writes).toBe(0);
    expect(result.before.findings.some((f) => f.rule === "label")).toBe(true);
    expect(result.after.findings.some((f) => f.rule === "label")).toBe(false);
    expect(result.after.lang).toBe("en");
    expect(
      result.spec.ops.some(
        (op) =>
          op.op === "setAttribute" &&
          op.name === "aria-label" &&
          op.value === "Email address",
      ),
    ).toBe(true);
  });
  it("produces real screenshots, recording, accessibility-tree tasks, and WCAG summaries", () => {
    expect(readFileSync(join(dir, "before.png")).length).toBeGreaterThan(1000);
    expect(result.artifacts.recording).toMatch(/webm$/);
    expect(result.before.tree).toContain("heading: Local sample");
    expect(result.after.tasks.keyboard.simulation).toBe(true);
    expect(result.metrics.new_violations_introduced).toBe(0);
    expect(result.gate.passed).toBe(true);
  });
  it("detects a hover-only menu without activating links", () =>
    expect(
      result.before.findings.some((f) => f.rule === "hover-only-menu"),
    ).toBe(true));
  it("preserves readable contrast when adjusting brand colour", () => {
    const color = improveContrast("#cc99cc", "#ffffff", 4.6)!;
    expect(
      contrastRatio(cssColorToRgb(String(color))!, [255, 255, 255]),
    ).toBeGreaterThanOrEqual(4.6);
    expect(improveContrast("#111111", "#ffffff", 4.6)).toBeNull();
  });
  it("adds focus repair only for observed missing focus and contrasts with the surrounding surface", () => {
    const rules = result.spec.ops
      .flatMap((op) => (op.op === "injectCSS" ? op.rules : []))
      .filter((r) => r.selector.state === "focus-visible");
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.length).toBeLessThan(
      result.before.elements.filter((e) => e.tabIndex >= 0).length,
    );
    const control = rules.find((r) => r.selector.id === "control")!;
    const color = control.declarations.find(
      (d) => d.property === "outline-color",
    )!.value;
    expect(
      contrastRatio(cssColorToRgb(String(color))!, [255, 255, 255]),
    ).toBeGreaterThanOrEqual(config.focusMinContrast);
  });
  it("rejects robots-disallowed paths and non-public URLs by default", async () => {
    const policy = new CrawlPolicy(config);
    await expect(policy.allow(origin + "/private")).rejects.toThrow(
      "disallows",
    );
    await expect(validateUrl(origin)).rejects.toThrow("Private");
    for (const ip of [
      "::1",
      "::ffff:127.0.0.1",
      "10.0.0.1",
      "169.254.169.254",
      "100.64.0.1",
    ])
      expect(privateAddress(ip)).toBe(true);
    expect(privateAddress("8.8.8.8")).toBe(false);
  });
  it("cannot turn metadata exceptions into arbitrary root/form mutations", async () => {
    const context = await browser.newContext();
    await installRuntime(context);
    const page = await context.newPage();
    await page.goto(origin);
    for (const op of [
      { op: "setAttribute", selector: "html", name: "role", value: "button" },
      {
        op: "setAttribute",
        selector: "input",
        name: "onfocus",
        value: "alert(1)",
      },
      { op: "setAttribute", selector: "input", name: "type", value: "hidden" },
      { op: "setAttribute", selector: "html", name: "lang", value: "<script>" },
    ])
      expect(
        (
          await applyRuntime(page, {
            id: "unsafe",
            version: 0,
            ops: [op] as never,
          })
        ).ok,
      ).toBe(false);
    const attack = await applyRuntime(page, {
      id: "unsafe-target",
      version: 0,
      ops: [
        {
          op: "setAttribute",
          selector: "main",
          name: "aria-label",
          value: "Hidden structure",
        },
      ],
    });
    expect(attack.ok).toBe(false);
    await context.close();
  });
  it("fences generated specs to the audited path/query", async () => {
    const context = await browser.newContext();
    await installRuntime(context);
    const page = await context.newPage();
    await page.goto(origin + "/different");
    const applied = await applyRuntime(page, result.spec);
    expect(applied.ok).toBe(false);
    expect(applied.error).toContain("scope");
    await context.close();
  });
  it("repairs every represented common image/link/contrast error with labelled fallback sources", () => {
    expect(
      result.after.findings.filter((f) =>
        ["image-alt", "link-name", "color-contrast", "select-name"].includes(
          f.rule,
        ),
      ),
    ).toEqual([]);
    expect(
      result.patchEvidence?.some((e) => e.source.includes("filename")),
    ).toBe(true);
    expect(
      result.patchEvidence?.some(
        (e) => e.source.startsWith("decorative:") && e.value === "",
      ),
    ).toBe(true);
    expect(
      result.spec.ops.some(
        (o) => o.op === "injectCSS" && o.rules.some((r) => r.selector.path),
      ),
    ).toBe(true);
  });
  it("rejects generic/numeric alt guesses and does not hide thin informative images", () => {
    const c = loadConfig();
    for (const name of [
      "img_0234",
      "banner-final-v2",
      "hero",
      "icon",
      "aabbccddeeff1234",
      "teaser_right1",
    ])
      expect(descriptiveWords(name, c)).toBeNull();
    expect(descriptiveWords("blue-scarf.png", c)).toBe("blue scarf");
    const e = result.before.elements.find((e) => e.image)!;
    expect(
      imageName(
        {
          ...e,
          src: "https://example.org/img_0234.png",
          href: undefined,
          context: "",
          figcaption: undefined,
          title: "",
          role: "",
          width: 40,
          height: 40,
          naturalWidth: 40,
          naturalHeight: 40,
        },
        c,
      ),
    ).toBeNull();
    const thin = imageName(
      {
        ...e,
        src: "https://example.org/red-flower.png",
        href: undefined,
        context: "",
        figcaption: undefined,
        title: "",
        role: "",
        width: 1,
        height: 100,
        naturalWidth: 1,
        naturalHeight: 100,
      },
      c,
    );
    expect(thin?.value).not.toBe("");
    expect(result.altQuality?.bySource.filename?.count).toBe(1);
    expect(result.altQuality?.unverifiedDescriptions).toBe(1);
  });
  it("leaves uniform unloaded-looking image crops out of vision descriptions", async () => {
    const context = await browser.newContext();
    try {
      await installRuntime(context);
      await new CrawlPolicy(config).install(context);
      const page = await context.newPage();
      await page.goto(origin);
      const image = result.before.elements.find((e) => e.image)!;
      await expect(captureImage(page, image, config)).rejects.toThrow(
        "Uniform or placeholder",
      );
    } finally {
      await context.close();
    }
  });
  it("rejects executable or ambiguous positional CSS specifications", () => {
    for (const path of [[0], [-1], ["1);display:none"], new Array(65).fill(1)])
      expect(
        parsePatchSpec({
          id: "bad",
          version: 0,
          ops: [
            {
              op: "injectCSS",
              rules: [
                {
                  selector: { path },
                  declarations: [{ property: "color", value: "#111111" }],
                },
              ],
            },
          ],
        }).ok,
      ).toBe(false);
    expect(
      parsePatchSpec({
        id: "bad",
        version: 0,
        ops: [
          {
            op: "injectCSS",
            rules: [
              {
                selector: { path: [2, 1], id: "x" },
                declarations: [{ property: "color", value: "#111111" }],
              },
            ],
          },
        ],
      }).ok,
    ).toBe(false);
  });
  it("counts a new violation even if another violation of the same rule disappears", () => {
    const f = {
      rule: "label",
      selector: "#one",
      source: "axe" as const,
      groups: ["blind_sr" as const],
      help: "Label",
    };
    expect(newViolations([f], [{ ...f, selector: "#two" }])).toBe(1);
  });
  it("requires exact active approval and produces native source changes", () => {
    const receipt = {
      specDigest: digest(result.spec),
      url: result.finalUrl,
      approvedAt: new Date().toISOString(),
      rollout: 10,
      flag: "test",
    };
    expect(approvedSpec(result, receipt).id).toBe(result.spec.id);
    expect(() => approvedSpec(result, { ...receipt, revoked: true })).toThrow(
      "approval",
    );
    expect(() =>
      approvedSpec({ ...result, spec: { ...result.spec, ops: [] } }, receipt),
    ).toThrow("approval");
    const source = nativeHtml(html, result.spec);
    expect(source.html).toContain('lang="en"');
    expect(source.html).toContain('aria-label="Email address"');
    expect(source.html.startsWith("<!DOCTYPE html>")).toBe(true);
  });
  it("compares identical viewports when live keyboard checks scroll a long page", async () => {
    tall = true;
    try {
      expect((await recheck(result, config)).passed).toBe(true);
    } finally {
      tall = false;
    }
  }, 30000);
  it("escapes owner-report page text and honestly labels limits", () => {
    const report = renderReport({
      ...result,
      finalUrl: "https://example.com/?x=<script>alert(1)</script>",
    });
    expect(report).not.toContain("?x=<script>");
    expect(report).toContain("simulation of assistive technology");
    expect(report).toContain("not a compliance percentage");
  });
});
