import { LanguageGenerator } from "../languages/generate.ts";
import { chromium, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadConfig } from "../config.ts";
import { CrawlPolicy } from "../policy.ts";
import { collect } from "../scan.ts";
import { installRuntime } from "../runtime.ts";
import { newViolations } from "../evaluate.ts";
import { reachDigest } from "../../runtime/reach-schema.js";
import { reachConfig, rewrite, hash } from "./model.ts";
import { captions } from "./captions.ts";
export async function installReach(page: Page, reach: unknown) {
  return page.evaluate(
    `(async()=>{const {mountReach}=await import('/__lift_audit_runtime/reach-runtime.js');const api=await mountReach(${JSON.stringify(reach)});window.__reach=api;return !!api;})()`,
  );
}
export async function prepareReach(
  url: string,
  out: string,
  configFile?: string,
  media?: { file: string; source: string; withText?: boolean },
) {
  const dir = resolve(out);
  mkdirSync(dir, { recursive: true });
  const c = reachConfig(configFile),
    scan = loadConfig();
  scan.gemini.enabled = false;
  scan.vision.local.enabled = false;
  scan.allowLocal = ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
  const policy = new CrawlPolicy(scan);
  await policy.allow(url, false);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  try {
    await policy.install(context);
    await installRuntime(context);
    // Reuse the scanner's isolated runtime transport without shipping audit routes to users.
    await context.route("**/__lift_audit_runtime/reach-*.js", (route) => {
      const file = new URL(route.request().url()).pathname.split("/").pop()!;
      if (!["reach-runtime.js", "reach-schema.js"].includes(file))
        return route.abort();
      return route.fulfill({
        contentType: "application/javascript",
        body: readFileSync(
          new URL("../../runtime/" + file, import.meta.url),
          "utf8",
        ),
      });
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(700);
    const before = await collect(page, scan);
    await page.screenshot({ path: join(dir, "before.png") });
    const blocks =
      media && !media.withText
        ? []
        : ((await page.evaluate(({ minWords, maxChars, maxBlocks }) => {
            const root =
              document.querySelector("main,article,[role=main]") ||
              document.body;
            const path = (el: Element) => {
              const p = [];
              let n: Element | null = el;
              while (n && n !== document.documentElement) {
                p.unshift(
                  ":nth-child(" +
                    ([...n.parentElement!.children].indexOf(n) + 1) +
                    ")",
                );
                n = n.parentElement;
              }
              return ":root > " + p.join(" > ");
            };
            return [...root.querySelectorAll("p,li")]
              .filter(
                (el) =>
                  !el.children.length &&
                  !el.closest(
                    "a,button,form,[contenteditable],[aria-live],[role=alert],[data-lift-essential]",
                  ) &&
                  !!el.getClientRects().length &&
                  (el.textContent || "").trim().split(/\s+/).length >=
                    minWords &&
                  (el.textContent || "").length <= maxChars,
              )
              .slice(0, maxBlocks)
              .map((el) => ({ selector: path(el), original: el.textContent! }));
          }, c)) as { selector: string; original: string }[]);
    const generator = new LanguageGenerator(c.multilingualModel, c.cacheDir + "/multilingual", 18, { provider: c.multilingualProvider || "gemini" });
    const generated = [];
    const metrics = [];
    for (const b of blocks) {
      const result = await rewrite(b.original, c, generator);
      generated.push({ ...b, variants: result.variants, languages: result.variantLanguages });
      metrics.push({ selector: b.selector, ...result });
    }
    const mediaResults = [];
    if (media) {
      const found = await page
        .locator("video")
        .evaluateAll(
          (videos, src) =>
            videos.some(
              (v) =>
                !v.querySelector(
                  "track[kind=captions],track[kind=subtitles]",
                ) &&
                [
                  (v as HTMLVideoElement).currentSrc,
                  (v as HTMLVideoElement).src,
                  ...[...v.querySelectorAll("source")].map((s) => s.src),
                ].includes(src),
            ),
          media.source,
        );
      if (!found) throw Error("No matching captionless video");
      const result = await captions(
        media.file,
        c.whisperModel,
        join(c.cacheDir, "captions"),
      );
      mediaResults.push({ source: media.source, lang: "en", vtt: result.vtt });
      writeFileSync(
        join(dir, "transcription.json"),
        JSON.stringify(result, null, 2),
      );
      writeFileSync(join(dir, "captions.vtt"), result.vtt);
    }
    if (!generated.length && !mediaResults.length)
      throw Error(
        "No eligible dense text or captionless video; no reach spec created",
      );
    const u = new URL(page.url());
    const content = {
      version: 1,
      origin: u.origin,
      pathname: u.pathname,
      search: u.search,
      blocks: generated,
      captions: mediaResults,
    };
    const variants = [
      "original",
      ...new Set(generated.flatMap((b) => Object.keys(b.variants))),
    ].sort();
    const hindiReviews = generated.flatMap(b => Object.entries(b.variants)
      .filter(([mode]) => b.languages[mode as keyof typeof b.languages]?.split("-")[0] === "hi")
      .map(([mode, text]) => ({ digest: "sha256:" + hash({ original: b.original, hi: text }), mode,
        status: c.reviewedHindi.includes("sha256:" + hash({ original: b.original, hi: text })) ? "approved" : "pending" })));
    const pendingHindi = hindiReviews.some((r) => r.status !== "approved");
    const reach = {
      ...content,
      gate: {
        passed: true,
        hindiReviewed: true,
        newViolations: 0,
        variants,
        digest: await reachDigest(content),
      },
    };
    if (!(await installReach(page, reach)))
      throw Error("Reach runtime refused source/scope");
    const perVariant = [];
    let newCount = 0;
    for (const mode of variants) {
      if (generated.length)
        await page
          .getByRole("combobox", { name: "Reading mode" })
          .selectOption(mode);
      await page.waitForTimeout(150);
      const after = await collect(page, scan);
      const introduced = newViolations(before.findings, after.findings);
      newCount += introduced;
      perVariant.push({
        mode,
        newViolations: introduced,
        findings: after.findings.filter(
          (f) =>
            f.source === "axe" &&
            !before.findings.some(
              (b) => b.rule === f.rule && b.selector === f.selector,
            ),
        ),
      });
      await page.screenshot({ path: join(dir, mode + ".png") });
    }
    reach.gate.passed = newCount === 0 && !pendingHindi;
    reach.gate.hindiReviewed = !pendingHindi;
    reach.gate.newViolations = newCount;
    writeFileSync(join(dir, "reach.json"), JSON.stringify(reach, null, 2));
    writeFileSync(
      join(dir, "metrics.json"),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          provider: [...new Set(metrics.map(m => m.provider))].join(" + ") || "media transcription only",
          readability: metrics,
          perVariant,
          hindiReviews,
          policyBlocked: policy.blocked.length,
        },
        null,
        2,
      ),
    );
    if (pendingHindi)
      throw Error(
        "Experimental Hindi awaits exact-output bilingual review. No traffic-ready reach artifact produced; review digests in metrics.json.",
      );
    if (newCount)
      throw Error("Reach variant introduced axe violations; traffic blocked");
    return { reach, metrics, dir };
  } finally {
    await context.close();
    await browser.close();
  }
}
