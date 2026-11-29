import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { createServer, type Server } from "node:http";
import { chromium, type Browser, type BrowserContext } from "@playwright/test";
import { PNG } from "pngjs";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { readFileSync } from "node:fs";
import { loadConfig } from "../../fixer/config.ts";
import { CrawlPolicy } from "../../fixer/policy.ts";
import { installRuntime, applyRuntime } from "../../fixer/runtime.ts";
import { fallbackOps, writeSpec } from "../../fixer/writer.ts";
import { collect, taskProbe } from "../../fixer/scan.ts";
import {
  PATCH_OPS,
  parsePatchSpec,
  type PatchOp,
} from "../../shared/patch-spec.ts";
import { PATCH_OPS as runtimeOps } from "../../runtime/patch-rules.js";
import {
  controlledVisualDiff,
  pauseCarousels,
  installStableCapture,
  navigateHtml,
  stableAxe,
  nodeInventory,
  newFindingOnNewNode,
} from "../../fixer/stability.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
let browser: Browser, server: Server, origin: string;
let robotsStatus = 404,
  robotsBody = "",
  uaRetries = 0,
  rotatingLoads = 0;
const c = {
  ...loadConfig(),
  fingerprints: { ...loadConfig().fingerprints, enabled: false, learn: false },
  allowLocal: true,
  settleMs: 10,
  stepMs: 0,
  gemini: { ...loadConfig().gemini, enabled: false },
  vision: {
    ...loadConfig().vision,
    local: { ...loadConfig().vision.local, enabled: false },
  },
};
beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((req, res) => {
    if (req.url === "/robots.txt") {
      res.statusCode = robotsStatus;
      res.end(robotsBody);
      return;
    }
    if (
      req.url === "/ua" &&
      !String(req.headers["user-agent"]).includes("LiftAccessibilityAudit")
    ) {
      uaRetries++;
      res.setHeader("Content-Type", "application/json");
      res.end("{}");
      return;
    }
    if (req.url === "/rotating") {
      res.setHeader("Content-Type", "text/html");
      rotatingLoads++;
      res.end(
        `<html lang="en"><title>Live control</title><body><main><h1>Live page</h1><p>Independent stable text.</p>${rotatingLoads % 2 ? '<iframe src="about:blank"></iframe>' : ""}</main></body></html>`,
      );
      return;
    }
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<html lang="en"><title>Control</title><body><main><h1>Control</h1><p>Stable content</p></main></body></html>',
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => {
  await browser.close();
  server.close();
});
async function withPage(html: string, run: (page: any) => Promise<void>) {
  const context = await browser.newContext({ bypassCSP: true });
  try {
    await installRuntime(context);
    const page = await context.newPage();
    await page.goto(origin);
    await page.setContent(
      '<html lang="en"><title>Sample</title><body>' +
        html +
        "<footer>Independent footer content</footer></body></html>",
    );
    await run(page);
  } finally {
    await context.close();
  }
}
const spec = (ops: PatchOp[]) => ({ id: "s7", version: 0 as const, ops });
describe("general repair safety", () => {
  it("withholds a delayed focus jump even with zero presentation wait", async () => {
    await withPage(
      `<main><h1>Actions</h1><button id="trap" onfocus="if(!window.scheduled){window.scheduled=true;setTimeout(()=>document.getElementById('trap').focus(),110)}">First</button><button>Second</button><button>Third</button><button>Fourth</button><button>Fifth</button><button>Sixth</button></main>`,
      async (page) => {
        const probe = await taskProbe(page, {
          ...c,
          keyboardSteps: 6,
          stepMs: 0,
        });
        expect(
          probe.findings.some((f) => f.rule === "probe-semantics-changing"),
        ).toBe(true);
        expect(probe.tasks.keyboard.completed).toBe(false);
      },
    );
  });
  it("withholds delayed changes to an external referenced accessible name", async () => {
    await withPage(
      `<main><h1>Actions</h1><span id="name">Original</span><button aria-labelledby="name" onfocus="setTimeout(()=>document.getElementById('name').textContent='Changed',110)"></button><button>Second</button></main>`,
      async (page) => {
        const probe = await taskProbe(page, {
          ...c,
          keyboardSteps: 2,
          stepMs: 0,
        });
        expect(
          probe.findings.some((f) => f.rule === "probe-semantics-changing"),
        ).toBe(true);
        expect(probe.tasks.keyboard.completed).toBe(false);
      },
    );
  });
  it("does not copy hidden or executable sibling text into a visible control's label context", async () => {
    await withPage(
      '<main><h1>Account</h1><p hidden>Delete account</p><input id="unknown"><script type="application/json">{"hint":"Private hint"}</script><input id="next"><p>Email address</p><input id="visible"></main>',
      async (page) => {
        const scan = await collect(page, c);
        expect(scan.elements.find((e) => e.id === "unknown")?.context).toBe("");
        expect(scan.elements.find((e) => e.id === "next")?.context).toBe("");
        expect(scan.elements.find((e) => e.id === "visible")?.context).toBe(
          "Email address",
        );
      },
    );
  });
  it("shares the writer/gate/runtime op vocabulary and rejects a non-op named contrast", () => {
    expect(PATCH_OPS).toBe(runtimeOps);
    const schema = JSON.parse(
      readFileSync(
        new URL("../../shared/patch-spec.schema.json", import.meta.url),
        "utf8",
      ),
    );
    expect(
      schema.$defs.op.oneOf.map((o: any) => o.properties.op.const),
    ).toEqual([...PATCH_OPS]);
    expect(parsePatchSpec(spec([{ op: "contrast" } as any])).ok).toBe(false);
  });
  it("does not promote cursor-pointer div soup, unnamed handlers, or handlerless roles; caps named handlers", async () => {
    await withPage(
      "<main><h1>Actions</h1>" +
        Array.from(
          { length: 20 },
          (_, i) =>
            `<div id="pointer${i}" style="cursor:pointer">Pointer ${i}</div><span id="named${i}" title="Action ${i}" onclick="void 0">Action ${i}</span>`,
        ).join("") +
        '<div role="button" id="fake">No action</div><span id="empty" onclick="void 0"></span></main>',
      async (page) => {
        const scan = {
          ...(await collect(page, c)),
          tasks: {} as any,
          tree: "",
        };
        const ops = fallbackOps(scan, c).ops.filter(
          (o) => o.op === "promoteToControl",
        );
        expect(ops).toHaveLength(c.keyboardRepairLimit);
        expect(ops.every((o: any) => o.selector.startsWith("#named"))).toBe(
          true,
        );
        for (const selector of ["#pointer0", "#fake", "#empty"])
          expect(
            (
              await applyRuntime(
                page,
                spec([{ op: "promoteToControl", selector, as: "button" }]),
              )
            ).ok,
          ).toBe(false);
        for (const selector of ["#pointer0", "#empty"])
          expect(
            (
              await applyRuntime(
                page,
                spec([
                  {
                    op: "setAttribute",
                    selector,
                    name: "tabindex",
                    value: "0",
                  },
                ]),
              )
            ).ok,
          ).toBe(false);
        expect((await applyRuntime(page, spec(ops))).ok).toBe(true);
        const after = await collect(page, c);
        expect(
          after.findings.filter((f) => f.rule === "aria-command-name"),
        ).toEqual([]);
      },
    );
  });
  it("rejects a lower rendered ratio even when WCAG still passes; skips gradients and inherited failures", async () => {
    await withPage(
      '<main><h1>Colours</h1><p id="good" style="color:#000;background:#fff">Good contrast</p><p id="parent" style="color:#aaa;background:#fff">Low contrast <span style="background:#000;color:inherit">Dark child</span></p><p id="gradient" style="background:linear-gradient(white,black);color:#aaa">Gradient</p></main>',
      async (page) => {
        const paint = (id: string, color: string): PatchOp => ({
          op: "injectCSS",
          rules: [
            {
              selector: { id },
              declarations: [
                { property: "color", value: color, important: true },
              ],
            },
          ],
        });
        expect(
          (await applyRuntime(page, spec([paint("good", "#555555")]))).error,
        ).toContain("decreased");
        expect(
          (await applyRuntime(page, spec([paint("parent", "#111111")]))).ok,
        ).toBe(false);
        expect(
          (await applyRuntime(page, spec([paint("gradient", "#111111")]))).ok,
        ).toBe(false);
        expect(
          await page
            .locator("#good")
            .evaluate((e: Element) => getComputedStyle(e).color),
        ).toBe("rgb(0, 0, 0)");
      },
    );
  });
  it("runtime accepts every op emitted by the writer on evidence-backed residuals", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-s7-"));
    try {
      await withPage(
        '<div id="content"><h1>Delivery</h1><p>Delivery information for your order and account.</p><p>Email address</p><input id="email"><button id="icon" data-icon="search"></button><a id="empty" href="/shipping-policy"></a><a href="/about"><img id="repeat" alt="About us" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">About us</a><button id="hidden" aria-hidden="true">Account</button><span id="action" onclick="void 0">Open details</span><p id="muted" style="color:#aaa;background:#fff">Please read this delivery information.</p></div>',
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {} as any,
            tree: "",
          };
          const written = await writeSpec(
            page,
            scan,
            { ...c, rules: { ...c.rules, targets: false } },
            dir,
          );
          expect(written.rejected).toEqual([]);
          for (const op of written.spec.ops) {
            expect(PATCH_OPS).toContain(op.op);
            const result = await applyRuntime(page, {
              ...written.spec,
              id: "op-" + JSON.stringify(op).length,
              ops: [op],
            });
            expect(result.ok, JSON.stringify({ op, result })).toBe(true);
          }
          expect(await page.locator("#repeat").getAttribute("alt")).toBe("");
          expect(
            await page.locator("#hidden").getAttribute("aria-hidden"),
          ).toBe("false");
          expect(await page.locator("#content").getAttribute("role")).toBe(
            "main",
          );
          const after = await collect(page, c);
          expect(
            after.findings.filter((f) =>
              [
                "label",
                "button-name",
                "link-name",
                "image-redundant-alt",
                "aria-hidden-focus",
                "region",
                "color-contrast",
              ].includes(f.rule),
            ),
          ).toEqual([]);
        },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("cannot truncate a synthesized name away from its control promotion", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-s7-budget-"));
    try {
      await withPage(
        '<main><h1>Actions</h1><span id="action" title="Open details" onclick="void 0">Details</span></main>',
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {} as any,
            tree: "",
          };
          const result = await writeSpec(
            page,
            scan,
            {
              ...c,
              maxPatches: 1,
              rules: {
                ...c.rules,
                focus: false,
                targets: false,
                contrast: false,
              },
            },
            dir,
          );
          expect(result.spec.ops).toEqual([]);
          expect(
            result.pending.some((message) =>
              message.includes("name/promotion pair"),
            ),
          ).toBe(true);
        },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("cannot erase an image-only link name or reveal an inert/hidden subtree", async () => {
    await withPage(
      '<main><h1>Controls</h1><a href="/about"><img id="only" alt="About us"></a><div aria-hidden="true"><button id="hidden">Hidden</button></div></main>',
      async (page) => {
        expect(
          (
            await applyRuntime(
              page,
              spec([
                {
                  op: "setAttribute",
                  selector: "#only",
                  name: "alt",
                  value: "",
                },
              ]),
            )
          ).ok,
        ).toBe(false);
        expect(
          (
            await applyRuntime(
              page,
              spec([
                {
                  op: "setAttribute",
                  selector: "#hidden",
                  name: "aria-hidden",
                  value: "false",
                },
              ]),
            )
          ).ok,
        ).toBe(false);
      },
    );
  });
});
describe("untreated controls and crawl policy", () => {
  it("honours explicit Disallow, permits unavailable 4xx, and defers 429/5xx", async () => {
    for (const status of [403, 404, 410, 418]) {
      robotsStatus = status;
      await expect(
        new CrawlPolicy(c).allow(origin, false),
      ).resolves.toBeUndefined();
    }
    for (const status of [429, 500, 503]) {
      robotsStatus = status;
      await expect(new CrawlPolicy(c).allow(origin, false)).rejects.toThrow(
        "deferred",
      );
    }
    robotsStatus = 200;
    robotsBody = "User-agent: *\nDisallow: /private";
    await expect(
      new CrawlPolicy(c).allow(origin + "/private", false),
    ).rejects.toThrow("disallows");
    robotsStatus = 404;
    robotsBody = "";
  });
  it("retries non-HTML once with an identifying normal browser UA", async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await navigateHtml(page, origin + "/ua", c);
      expect(uaRetries).toBe(1);
    } finally {
      await context.close();
    }
  });
  it("masks only untreated drift and still catches changes elsewhere", () => {
    const png = () => {
      const p = new PNG({ width: 30, height: 30 });
      p.data.fill(255);
      return p;
    };
    const a = png(),
      b = png(),
      candidate = png();
    const black = (p: PNG, x: number, y: number) =>
      p.data.fill(0, (y * 30 + x) * 4, (y * 30 + x) * 4 + 3);
    black(b, 4, 4);
    black(candidate, 4, 4);
    const images = [a, b].map((p) => PNG.sync.write(p));
    expect(
      controlledVisualDiff(
        { images, threshold: 0.2 },
        PNG.sync.write(candidate),
      ).change,
    ).toBe(0);
    black(candidate, 20, 20);
    expect(
      controlledVisualDiff(
        { images, threshold: 0.2 },
        PNG.sync.write(candidate),
      ).change,
    ).toBeGreaterThan(0);
  });
  it("withholds changing untreated iframe baselines without charging a regression", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-s7-unstable-"));
    try {
      const result = await evaluateUrl(
        origin + "/rotating",
        { ...c, keyboardSteps: 2, hoverProbeLimit: 0 },
        dir,
        browser,
      );
      expect(result.gate.passed).toBe(false);
      expect(result.gate.status).toBe("unstable");
      expect(result.metrics.new_violations_introduced).toBe(0);
      expect(result.score).toBe(0);
      expect(result.spec.ops).toEqual([]);
      expect(result.stability!.samples).toBeGreaterThanOrEqual(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
  it("freezes animation/media and identifies late iframes as ambiguous live nodes", async () => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    try {
      await installStableCapture(context);
      const page = await context.newPage();
      await navigateHtml(page, origin, c);
      await page.addStyleTag({
        content:
          "@keyframes shift{to{transform:translateX(100px)}}h1{animation:shift 1s infinite}",
      });
      expect(
        await page
          .locator("h1")
          .evaluate((e) => getComputedStyle(e).animationName),
      ).toBe("none");
      await page.evaluate(() => {
        (document.querySelector("h1") as any).swiper = {
          autoplay: {
            stop() {
              (window as any).__carouselStopped = true;
            },
          },
        };
      });
      expect(await pauseCarousels(page)).toBe(1);
      expect(await page.evaluate(() => (window as any).__carouselStopped)).toBe(
        true,
      );
      expect((await stableAxe(page, c)).stable).toBe(true);
      await nodeInventory(page);
      await page.evaluate(() => {
        const f = document.createElement("iframe");
        f.id = "ad";
        document.body.append(f);
      });
      expect(
        await newFindingOnNewNode(page, [
          {
            source: "axe",
            rule: "frame-title",
            selector: "#ad",
            help: "Title",
            groups: ["blind_sr"],
          },
        ]),
      ).toBe(true);
    } finally {
      await context.close();
    }
  });
});

describe("passive activation observation", () => {
  it("records early listeners and properties, preserves dispatch/removal, and ignores expired or ambiguous registrations", async () => {
    await withPage(
      '<main><h1>Observed actions</h1><span id="early">Open details</span></main>',
      async (page) => {
        const observed = await page.evaluate(() => {
          const api = (window as any).__liftActivation;
          const el = document.getElementById("early")!;
          let calls = 0,
            receiver = false;
          function action(this: unknown) {
            calls++;
            receiver = this === el;
          }
          el.addEventListener("click", action);
          const added = api.has(el, "click");
          el.dispatchEvent(new MouseEvent("click"));
          el.removeEventListener("click", action);
          const removed = !api.has(el, "click");
          const abort = new AbortController();
          el.addEventListener("click", action, { signal: abort.signal });
          abort.abort();
          const aborted = !api.has(el, "click");
          let optionReads = 0;
          const options = {
            get capture() {
              optionReads++;
              return true;
            },
          };
          el.addEventListener("click", action, options);
          el.removeEventListener("click", action, true);
          (el as HTMLElement).onclick = action;
          const property = api.has(el, "click");
          (el as HTMLElement).onclick = null;
          const cleared = !api.has(el, "click");
          window.onclick = () => {};
          const windowProperty = api.has(window, "click");
          window.onclick = null;
          el.addEventListener("click", action, { once: true });
          const onceNotDurable = !api.has(el, "click");
          return {
            added,
            calls,
            receiver,
            removed,
            aborted,
            optionReads,
            property,
            cleared,
            windowProperty,
            onceNotDurable,
          };
        });
        expect(observed).toEqual({
          added: true,
          calls: 1,
          receiver: true,
          removed: true,
          aborted: true,
          optionReads: 1,
          property: true,
          cleared: true,
          windowProperty: true,
          onceNotDurable: true,
        });
      },
    );
  });
  it("fails open for an unobserved listener when installed late", async () => {
    const context = await browser.newContext({ bypassCSP: true });
    try {
      const page = await context.newPage();
      await page.goto(origin);
      await page.evaluate(() => {
        const el = document.createElement("span");
        el.id = "late";
        el.textContent = "Open details";
        el.addEventListener("click", () => {});
        document.body.append(el);
      });
      await installRuntime(context);
      await page.addScriptTag({
        path: new URL("../../runtime/activation-observer.js", import.meta.url)
          .pathname,
      });
      expect(
        await page.evaluate(() => (window as any).__liftActivation.early),
      ).toBe(false);
      const result = await applyRuntime(
        page,
        spec([{ op: "promoteToControl", selector: "#late", as: "button" }]),
      );
      expect(result.ok).toBe(false);
      expect(await page.locator("#late").getAttribute("role")).toBeNull();
    } finally {
      await context.close();
    }
  });
  it("caps cumulative keyboard repairs across separate specs", async () => {
    await withPage(
      "<main><h1>Actions</h1>" +
        Array.from(
          { length: 11 },
          (_, i) => `<span id="action${i}" onclick="void 0">Action ${i}</span>`,
        ).join("") +
        "</main>",
      async (page) => {
        for (let i = 0; i < 11; i++) {
          const result = await applyRuntime(page, {
            ...spec([
              { op: "promoteToControl", selector: `#action${i}`, as: "button" },
            ]),
            id: `cap-${i}`,
          });
          expect(result.ok).toBe(i < 10);
        }
      },
    );
  });
});
