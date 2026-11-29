import type { BrowserContext, Page } from "@playwright/test";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { writeFileSync } from "node:fs";
import { collect, collectEvidence } from "./scan.ts";
import type { Finding, FixerConfig } from "./types.ts";
import { AGENT } from "./policy.ts";

export const findingKey = (f: Finding) => `${f.source}|${f.rule}|${f.selector}`;
export function sameAxe(a: Finding[], b: Finding[]) {
  const keys = (fs: Finding[]) => fs.filter(f => f.source === "axe").map(findingKey).sort().join("\n");
  return keys(a) === keys(b);
}

/** Node identities are comparable only inside the same actual document. */
export function newAxeFindings(before: Finding[], after: Finding[]): Finding[] {
  const beforeDocs = new Set(before.map((f) => f.nodeDocument).filter(Boolean));
  const shared = new Set(
    after.map((f) => f.nodeDocument).filter((d) => d && beforeDocs.has(d)),
  );
  const key = (f: Finding) =>
    `${f.rule}|${f.nodeDocument && shared.has(f.nodeDocument) ? f.nodeKey || f.selector : f.selector}`;
  const known = new Set(before.filter((f) => f.source === "axe").map(key));
  return after.filter((f) => f.source === "axe" && !known.has(key(f)));
}

// Capture-only intervention, applied identically to controls and candidates.
// JS timers stay live: freezing arbitrary application timers could conceal defects.
export async function installStableCapture(context: BrowserContext) {
  await context.addInitScript(() => {
    const freeze = () => {
      if (!document.documentElement) return;
      if (!document.getElementById("lift-capture-motion")) {
        const css = document.createElement("style");
        css.id = "lift-capture-motion";
        css.textContent = "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;caret-color:transparent!important}";
        document.documentElement.append(css);
      }
      document.getAnimations?.().forEach(a => a.pause());
      document.querySelectorAll<HTMLMediaElement>("video,audio").forEach(m => {
        m.autoplay = false; m.pause();
      });
    };
    new MutationObserver(freeze).observe(document, { childList: true, subtree: true });
    document.addEventListener("play", event => (event.target as HTMLMediaElement).pause(), true);
    document.addEventListener("DOMContentLoaded", freeze, { once: true });
    freeze();
  });
}

export async function navigateHtml(page: Page, url: string, c: FixerConfig) {
  let response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: c.navigationTimeoutMs });
  if (!/text\/html/i.test(response?.headers()["content-type"] || "")) {
    // One read-only retry with a normal browser UA that still identifies the crawler.
    const ua = await page.evaluate(() => navigator.userAgent);
    await page.setExtraHTTPHeaders({ "User-Agent": ua.replace("HeadlessChrome", "Chrome") + ` ${AGENT}/0.1` });
    response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: c.navigationTimeoutMs });
  }
  if (!response?.ok() || !/text\/html/i.test(response.headers()["content-type"] || ""))
    throw new Error("Origin did not return successful HTML after read-only browser-UA retry");
  await page.waitForTimeout(c.settleMs);
  await pauseCarousels(page);
  return response;
}

/** Stop known public autoplay APIs without activating a page control or cancelling app timers. */
export async function pauseCarousels(page: Page) {
  return page.evaluate(() => {
    let stopped = 0;
    // Swiper publishes its instance on its container; no selector/site assumptions.
    for (const node of document.querySelectorAll("*")) {
      try {
        const instance = (node as any).swiper;
        if (typeof instance?.autoplay?.stop === "function") { instance.autoplay.stop(); stopped++; }
      } catch { /* unsupported/broken application instance */ }
    }
    const globals = window as any;
    for (const node of document.querySelectorAll('.carousel,[data-bs-ride="carousel"],[data-ride="carousel"]')) {
      try {
        const instance = globals.bootstrap?.Carousel?.getInstance(node);
        if (typeof instance?.pause === "function") { instance.pause(); stopped++; }
        const legacy = globals.jQuery?.(node)?.data?.("bs.carousel");
        if (typeof legacy?.pause === "function") { legacy.pause(); stopped++; }
      } catch { /* library absent */ }
    }
    for (const node of document.querySelectorAll(".slick-initialized")) {
      try {
        const instance = (node as any).slick;
        if (typeof instance?.slickPause === "function") { instance.slickPause(); stopped++; }
      } catch { /* library absent */ }
    }
    return stopped;
  });
}

export async function stableAxe(page: Page, c: FixerConfig) {
  let snapshot = await collect(page, c, { evidence: false });
  let changed = false;
  for (let attempt = 1; attempt < c.stabilityAttempts; attempt++) {
    await page.waitForTimeout(Math.min(c.settleMs, 500));
    const next = await collect(page, c, { evidence: false });
    if (sameAxe(snapshot.findings, next.findings)) return { snapshot: await collectEvidence(page, c, next.findings, next.axeIncomplete), stable: !changed };
    // Later convergence cannot erase variability already observed in this audit.
    changed = true;
    snapshot = next;
  }
  return { snapshot: await collectEvidence(page, c, snapshot.findings, snapshot.axeIncomplete), stable: false };
}

export interface VisualControl { images: Buffer[]; threshold: number }
// Pixels that changed in any pair of untreated captures cannot establish causality.
// Dilate the mask by two pixels for antialiasing/edge movement. Never mask from a candidate.
export function controlledVisualDiff(control: VisualControl, candidate: Buffer, out?: string) {
  const images = control.images.map(b => PNG.sync.read(b));
  const after = PNG.sync.read(candidate), last = images.at(-1)!;
  const pixels = last.width * last.height;
  if ([...images, after].some(i => i.width !== last.width || i.height !== last.height))
    return { change: 1, baselineDrift: 1, maskedPixels: 1 };
  const mask = new Uint8Array(pixels);
  let baselineDrift = 0;
  for (const prior of images.slice(0, -1)) {
    const diff = new PNG({ width: last.width, height: last.height });
    const n = pixelmatch(prior.data, last.data, diff.data, last.width, last.height,
      { threshold: control.threshold, diffMask: true, includeAA: true });
    baselineDrift = Math.max(baselineDrift, n / pixels);
    for (let p = 0; p < pixels; p++) if (diff.data[p * 4 + 3]) {
      const x = p % last.width, y = Math.floor(p / last.width);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (x + dx >= 0 && x + dx < last.width && y + dy >= 0 && y + dy < last.height)
          mask[(y + dy) * last.width + x + dx] = 1;
      }
    }
  }
  const diff = new PNG({ width: last.width, height: last.height });
  pixelmatch(last.data, after.data, diff.data, last.width, last.height,
    { threshold: control.threshold, diffMask: true, includeAA: true });
  let changed = 0, masked = 0;
  for (let p = 0; p < pixels; p++) {
    if (mask[p]) { masked++; diff.data.fill(0, p * 4, p * 4 + 4); }
    else if (diff.data[p * 4 + 3]) changed++;
  }
  if (out) writeFileSync(out, PNG.sync.write(diff));
  return { change: changed / Math.max(1, pixels - masked), baselineDrift, maskedPixels: masked / pixels };
}

// A new node on the patched page that was absent immediately before applying is
// ambiguous on a live page. It is withheld for re-scan, never automatically excused.
export async function nodeInventory(page: Page) {
  await page.evaluate(() => {
    (window as any).__liftBaselineNodes = new WeakSet(document.querySelectorAll("*"));
  });
}
export async function newFindingOnNewNode(page: Page, findings: Finding[]) {
  return page.evaluate(fs => fs.some(f => {
    if (f.selector.includes(" >>> ")) {
      const frameSelector = f.selector.split(" >>> ")[0];
      try { const frame = document.querySelector(frameSelector); return !frame || !(window as any).__liftBaselineNodes?.has(frame); }
      catch { return true; }
    }
    try {
      const node = document.querySelector(f.selector);
      return !node || !(window as any).__liftBaselineNodes?.has(node);
    } catch { return true; }
  }), findings);
}
