import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { OllamaVisionProvider } from "./vision.ts";
import { CrawlPolicy } from "./policy.ts";
import { captureImage } from "./image-capture.ts";
import { readImageText } from "./ocr.ts";
import { collect } from "./scan.ts";
import { imageContext } from "./alt-compose.ts";
import { destinationName } from "./writer.ts";
import { escapeHtml } from "./report.ts";
import type { FixerConfig } from "./types.ts";
export async function sampleLocalVision(
  urls: string[],
  c: FixerConfig,
  outDir: string,
  count = 10,
  reuseDir?: string,
) {
  const out = resolve(outDir);
  mkdirSync(out, { recursive: true });
  const prior:
    { samples: { image: string; caption: string; url: string }[] } | undefined =
    reuseDir
      ? JSON.parse(readFileSync(join(reuseDir, "samples.json"), "utf8"))
      : undefined;
  const old = new Map(prior?.samples.map((s) => [s.image, s]));
  const local = new OllamaVisionProvider(
    c,
    join(process.env.HOME || out, "Desktop/lift-ops/llm-cache/s2/local"),
  );
  const browser = await chromium.launch({ headless: true });
  const samples: {
      url: string;
      image: string;
      caption: string;
      beforeCaption?: string;
      rawCaption?: string;
      chosenSource?: string;
      ocr?: string;
      context?: ReturnType<typeof imageContext>;
      source: string;
      accepted: boolean;
      reason?: string;
    }[] = [],
    failures: { url: string; reason: string }[] = [];
  try {
    for (const url of urls) {
      if (samples.length >= count) break;
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        serviceWorkers: "block",
      });
      try {
        const policy = new CrawlPolicy(c);
        await policy.allow(url, false);
        await policy.install(context);
        await context.addInitScript("globalThis.__name=(fn)=>fn;");
        const page = await context.newPage();
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: c.navigationTimeoutMs,
        });
        await page.waitForTimeout(c.settleMs);
        const scan = await collect(page, c);
        const images = scan.elements
          .filter(
            (e) => e.image && e.imageLoaded && e.width >= 96 && e.height >= 64,
          )
          .sort((a, b) => b.width * b.height - a.width * a.height);
        let perSite = 0;
        for (const e of images) {
          if (samples.length >= count || perSite >= 3) break;
          try {
            const image = await captureImage(page, e, c);
            const ocr = (await readImageText(page, e, c, true)) || "";
            const context = {
              ...imageContext(e, e.href ? destinationName(e.href) : null),
              ocr,
            };
            const value = await local.describe(image, context);
            const file = "sample-" + value.imageHash.slice(0, 20) + ".png";
            if (samples.some((s) => s.image === file)) continue;
            if (prior && !old.has(file)) {
              perSite++;
              continue;
            }
            writeFileSync(join(out, file), image);
            samples.push({
              url: page.url(),
              image: file,
              caption:
                value.text || (value.decorative ? "" : value.proposal || ""),
              beforeCaption: old.get(file)?.caption,
              rawCaption: value.proposal,
              chosenSource: value.altSource || value.source,
              ocr,
              context,
              source: value.source,
              accepted: !!value.text || !!value.decorative,
              reason: value.rejection,
            });
            perSite++;
          } catch {
            failures.push({
              url,
              reason: "Image capture or local description unavailable",
            });
          }
        }
      } catch {
        failures.push({
          url,
          reason: "Robots/navigation/scan unavailable; no sample claimed",
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  for (const before of prior?.samples || [])
    if (!samples.some((s) => s.image === before.image)) {
      copyFileSync(join(reuseDir!, before.image), join(out, before.image));
      samples.push({
        url: before.url,
        image: before.image,
        beforeCaption: before.caption,
        caption: "",
        source: "model (local): " + c.vision.local.model,
        accepted: false,
        reason:
          "Current source crop/context did not match; no composed alt claimed",
      });
    }
  const result = {
    sampledAt: new Date().toISOString(),
    provider: c.vision.local.model,
    scope:
      "Quality probes of actual image crops, including already-labelled images. These sample captions are NOT applied to existing alts.",
    samples,
    failures,
    localCalls: local.calls,
    cacheHits: local.cacheHits,
  };
  writeFileSync(join(out, "samples.json"), JSON.stringify(result, null, 2));
  const h = escapeHtml;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lift local vision quality samples</title><style>body{font:17px/1.6 system-ui;max-width:1100px;margin:auto;padding:24px;color:#193141;background:#f4f8f7}h1{line-height:1.1}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}article{background:white;padding:20px;border:1px solid #bbcfc7;border-radius:16px}img{max-width:100%;max-height:260px;object-fit:contain}.url{font-size:13px;overflow-wrap:anywhere}.badge{color:#126343;font-weight:700}</style><h1>Local vision: inspect the actual images</h1><p>${h(result.scope)} Provider: ${h(result.provider)} · ${samples.length} samples from ${new Set(samples.map((s) => new URL(s.url).hostname)).size} sites. A model caption is not human-verified. Rejected samples remain unfixed.</p><main>${samples.map((s, i) => `<article><p class="badge">${i + 1} · ${s.accepted ? "Passes automatic quality gate" : "Rejected"}</p><img src="${h(s.image)}" alt="Actual source crop for reviewing model caption"><p><strong>Before:</strong> ${h(s.beforeCaption ?? s.rawCaption ?? "(no caption)")}</p><p><strong>After:</strong> ${h(s.accepted ? s.caption || 'alt="" (duplicate same-link text)' : "UNFIXED — " + (s.caption || "no caption"))}</p><p>${h(s.chosenSource || s.source)}</p><p>${h(s.reason || "Requires owner/disabled-tester review for factual correctness.")}</p><p class="url">${h(s.url)}<br>${h(s.source)}</p></article>`).join("")}</main></html>`;
  writeFileSync(join(out, "report.html"), html);
  return result;
}
