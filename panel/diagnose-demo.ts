/** Independent proof assessor. Target rectangles never enter panel perception, planning, or fitness. */
import { chromium, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { installRuntime, applyRuntime } from "../fixer/runtime.ts";
import type { SiteResult } from "../fixer/types.ts";
const source = process.argv[2];
if (!source)
  throw new Error(
    "Usage: diagnose-demo OWNER_RESULT_DIRECTORY [OUTPUT_DIRECTORY]",
  );
const out = process.argv[3] ?? resolve(source, "target-audit");
await mkdir(out, { recursive: true });
const result = JSON.parse(
  await readFile(resolve(source, "result.json"), "utf8"),
) as SiteResult;
const panel = result.personaPanel;
if (!panel || !result.gate.passed)
  throw new Error("Passed-gate owner panel required");
async function targets(page: Page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'a,button,input,select,[role="button"],span',
      ),
    ]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          (el.matches('a,button,input,select,[role="button"]') ||
            getComputedStyle(el).cursor === "pointer")
        );
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          id: el.id,
          role: el.getAttribute("role"),
          name: el.getAttribute("aria-label") || el.innerText.slice(0, 100),
          width: r.width,
          height: r.height,
          x: r.x,
          y: r.y,
          tabIndex: el.tabIndex,
        };
      }),
  );
}
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({
    viewport: { width: 1024, height: 768 },
    serviceWorkers: "block",
  });
  await ctx.route("**/*", (route) =>
    ["GET", "HEAD", "OPTIONS"].includes(route.request().method())
      ? route.continue()
      : route.abort(),
  );
  await installRuntime(ctx);
  const page = await ctx.newPage();
  await page.goto(result.finalUrl);
  await page.waitForTimeout(600);
  const before = await targets(page);
  await page.screenshot({ path: resolve(out, "before.png") });
  const applied = await applyRuntime(page, result.spec);
  if (!applied.ok) throw new Error("Gated patch no longer applies");
  const after = await targets(page);
  await page.screenshot({ path: resolve(out, "after.png") });
  const stages = [];
  for (const [stage, run, rects] of [
    ["before", panel.before, before],
    ["after", panel.after, after],
  ] as const) {
    const motor = run?.results.find((r) => r.persona === "tremor");
    const samples = motor?.rates?.samples ?? [];
    const clicks: {
      requested: { x: number; y: number };
      actual: { x: number; y: number };
    }[] = [];
    const reasons: Record<string, number> = {};
    for (const s of samples) {
      const trace = JSON.parse(await readFile(s.tracePath, "utf8"));
      reasons[s.failureReason ?? "completed"] =
        (reasons[s.failureReason ?? "completed"] ?? 0) + 1;
      for (const row of trace.trace)
        if (row.action?.type === "click" && row.execution?.actual)
          clicks.push(row.execution);
    }
    const probe = await ctx.newPage();
    await probe.goto(result.finalUrl);
    if (stage === "after") await applyRuntime(probe, result.spec);
    if (clicks[0])
      await probe.mouse.click(clicks[0].actual.x, clicks[0].actual.y);
    await probe.waitForTimeout(200);
    const revealed = await targets(probe);
    await probe.screenshot({
      path: resolve(out, `${stage}-first-recorded-click.png`),
    });
    const allRects = [
      ...rects,
      ...revealed.filter(
        (r) =>
          !rects.some(
            (base) =>
              base.tag === r.tag &&
              base.id === r.id &&
              base.name === r.name &&
              base.x === r.x &&
              base.y === r.y,
          ),
      ),
    ];
    let zoomAudit;
    if (stage === "after") {
      await probe.evaluate(
        ({ zoom, blur }) => {
          document.documentElement.style.zoom = String(zoom);
          document.documentElement.style.filter = `blur(${blur}px)`;
        },
        { zoom: panel.config.zoom, blur: panel.config.blurPx },
      );
      zoomAudit = {
        geometry: await probe.evaluate(() => ({
          viewport: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
        })),
        targets: await targets(probe),
      };
      await probe.screenshot({ path: resolve(out, "after-zoom.png") });
    }
    await probe.close();
    const inside = (p: { x: number; y: number }, r: (typeof before)[number]) =>
      p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
    stages.push({
      stage,
      completed: motor?.rates?.completed,
      total: motor?.rates?.total,
      reasons,
      allPointerActions: clicks.length,
      firstRecordedClick: clicks[0],
      revealedTargets: revealed,
      zoomAudit,
      targets: allRects.map((r) => ({
        ...r,
        containsCalibratedJitterDisk:
          r.width >= 2 * panel.config.jitterRadius &&
          r.height >= 2 * panel.config.jitterRadius,
        requestsInside: clicks.filter((c) => inside(c.requested, r)).length,
        landingsInside: clicks.filter((c) => inside(c.actual, r)).length,
      })),
    });
  }
  await writeFile(
    resolve(out, "audit.json"),
    JSON.stringify(
      {
        label: "SIMULATED",
        at: new Date().toISOString(),
        source,
        scope:
          "Assessor-only DOM rectangles compared with recorded motor clicks. This is not planner input or a WCAG conformance assessment.",
        jitterRadius: panel.config.jitterRadius,
        patchOps: result.spec.ops,
        stages,
      },
      null,
      2,
    ),
  );
  await ctx.close();
  console.log(
    JSON.stringify({
      out,
      stages: stages.map((s) => ({
        stage: s.stage,
        total: s.total,
        allPointerActions: s.allPointerActions,
      })),
    }),
  );
} finally {
  await browser.close();
}
