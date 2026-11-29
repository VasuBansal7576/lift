import { spawnSync } from "node:child_process";
import type { CDPSession, Page } from "@playwright/test";
import { PNG } from "pngjs";
import { createHash } from "node:crypto";
import type { PanelConfig, PersonaId } from "./types.ts";
export interface AXItem {
  role: string;
  name: string;
  states: Record<string, unknown>;
}
export interface Word {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  contrast?: number;
  surface?: "inverted" | "plain";
  phrase?: boolean;
}
export interface Observation {
  kind: "accessibility" | "focus" | "screenshot-ocr";
  items?: AXItem[];
  words?: Word[];
  regions?: { x: number; y: number; width: number; height: number }[];
  width?: number;
  height?: number;
  note?: string;
}
export async function accessibility(cdp: CDPSession): Promise<AXItem[]> {
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  return nodes
    .filter((n) => !n.ignored)
    .map((n) => ({
      role: String(n.role?.value ?? ""),
      name: String(n.name?.value ?? ""),
      states: Object.fromEntries(
        (n.properties ?? [])
          .filter((p) =>
            [
              "focused",
              "focusable",
              "disabled",
              "checked",
              "expanded",
              "selected",
              "value",
              "required",
              "level",
            ].includes(p.name),
          )
          .map((p) => [p.name, p.value.value]),
      ),
    }));
}
const ocrCache = new Map<string, Word[]>();
function luminance(r: number, g: number, b: number) {
  const v = [r, g, b].map((x) => {
    const c = x / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function pixelEvidence(image: PNG, w: Word): Word {
  const samples: number[] = [],
    border: number[] = [];
  const left = Math.max(0, Math.floor(w.x) - 3),
    right = Math.min(image.width - 1, Math.ceil(w.x + w.width) + 3);
  const top = Math.max(0, Math.floor(w.y) - 3),
    bottom = Math.min(image.height - 1, Math.ceil(w.y + w.height) + 3);
  for (let y = top; y <= bottom; y += 2)
    for (let x = left; x <= right; x += 2) {
      const i = (y * image.width + x) * 4,
        l = luminance(image.data[i], image.data[i + 1], image.data[i + 2]);
      samples.push(l);
      if (y <= top + 2 || y >= bottom - 2 || x <= left + 2 || x >= right - 2)
        border.push(l);
    }
  samples.sort((a, b) => a - b);
  border.sort((a, b) => a - b);
  const low = samples[Math.floor(samples.length * 0.01)] ?? 0,
    high = samples[Math.floor(samples.length * 0.99)] ?? 0;
  return {
    ...w,
    contrast: (high + 0.05) / (low + 0.05),
    surface:
      (border[Math.floor(border.length / 2)] ?? 1) < 0.25 && high > 0.5
        ? "inverted"
        : "plain",
  };
}
function readOCR(png: Buffer, psm: string, scale: number): Word[] {
  const p = spawnSync("tesseract", ["stdin", "stdout", "--psm", psm, "tsv"], {
    input: png,
    encoding: "utf8",
    timeout: 6000,
    maxBuffer: 1024 * 1024,
    env: { ...process.env, OMP_THREAD_LIMIT: "1", OMP_NUM_THREADS: "1" },
  });
  if (p.status !== 0) return [];
  const groups = new Map<string, Word>(),
    words: Word[] = [];
  for (const line of p.stdout.split("\n").slice(1)) {
    const r = line.split("\t");
    if (r[0] !== "5" || Number(r[10]) < 40 || !r[11]?.trim()) continue;
    const w = {
      text: r[11].trim(),
      x: Number(r[6]) / scale,
      y: Number(r[7]) / scale,
      width: Number(r[8]) / scale,
      height: Number(r[9]) / scale,
    };
    words.push(w);
    const key = r.slice(1, 5).join("-"),
      prior = groups.get(key);
    if (prior) {
      const right = Math.max(prior.x + prior.width, w.x + w.width),
        bottom = Math.max(prior.y + prior.height, w.y + w.height);
      prior.x = Math.min(prior.x, w.x);
      prior.y = Math.min(prior.y, w.y);
      prior.width = right - prior.x;
      prior.height = bottom - prior.y;
      prior.text += " " + w.text;
    } else groups.set(key, { ...w });
  }
  return [...groups.values()]
    .map((w) => ({ ...w, phrase: /\s/.test(w.text) }))
    .concat(words.map((w) => ({ ...w, phrase: false })));
}
function darkRegions(image: PNG) {
  const step = 2,
    cols = Math.ceil(image.width / step),
    rows = Math.ceil(image.height / step),
    visited = new Uint8Array(cols * rows),
    regions: {
      x: number;
      y: number;
      width: number;
      height: number;
      area: number;
    }[] = [];
  const dark = (n: number) => {
    const x = (n % cols) * step,
      y = Math.floor(n / cols) * step,
      i = (y * image.width + x) * 4;
    return (
      luminance(image.data[i], image.data[i + 1], image.data[i + 2]) < 0.25
    );
  };
  for (let n = 0; n < visited.length; n++) {
    if (visited[n]) continue;
    visited[n] = 1;
    if (!dark(n)) continue;
    const queue = [n];
    let at = 0,
      left = cols,
      right = 0,
      top = rows,
      bottom = 0;
    while (at < queue.length) {
      const p = queue[at++],
        x = p % cols,
        y = Math.floor(p / cols);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (const q of [
        x > 0 ? p - 1 : -1,
        x + 1 < cols ? p + 1 : -1,
        y > 0 ? p - cols : -1,
        y + 1 < rows ? p + cols : -1,
      ]) {
        if (q < 0 || visited[q]) continue;
        visited[q] = 1;
        if (dark(q)) queue.push(q);
      }
    }
    const width = (right - left + 1) * step,
      height = (bottom - top + 1) * step;
    if (
      width >= 12 &&
      height >= 12 &&
      (queue.length * step * step) / (width * height) > 0.55
    )
      regions.push({
        x: left * step,
        y: top * step,
        width: Math.min(width, image.width - left * step),
        height: Math.min(height, image.height - top * step),
        area: queue.length,
      });
  }
  return regions.sort((a, b) => b.area - a.area).slice(0, 24);
}
export function invertedAtlas(image: PNG) {
  const regions = darkRegions(image),
    entries: {
      x: number;
      y: number;
      width: number;
      height: number;
      scale: number;
      atlasY: number;
    }[] = [];
  let height = 20,
    width = 20;
  for (const raw of regions.filter(
    (r) => (r.area * 4) / (r.width * r.height) > 0.85,
  )) {
    const inset = raw.width >= 160 && raw.height >= 40 ? 8 : 2;
    const r = {
      ...raw,
      x: raw.x + inset,
      y: raw.y + inset,
      width: raw.width - 2 * inset,
      height: raw.height - 2 * inset,
    };
    const scale = r.width < 80 && r.height < 80 ? 4 : r.width < 480 ? 2 : 1;
    if (height + r.height * scale + 40 > 4096) continue;
    entries.push({ ...r, scale, atlasY: height });
    height += r.height * scale + 40;
    width = Math.max(width, r.width * scale + 40);
  }
  const atlas = new PNG({ width: Math.ceil(width), height: Math.ceil(height) });
  atlas.data.fill(255);
  for (const r of entries)
    for (let y = 0; y < r.height * r.scale; y++)
      for (let x = 0; x < r.width * r.scale; x++) {
        const src =
            ((r.y + Math.floor(y / r.scale)) * image.width +
              r.x +
              Math.floor(x / r.scale)) *
            4,
          dst = ((r.atlasY + y) * atlas.width + 20 + x) * 4;
        const value =
          luminance(image.data[src], image.data[src + 1], image.data[src + 2]) >
          0.12
            ? 0
            : 255;
        atlas.data[dst] = value;
        atlas.data[dst + 1] = value;
        atlas.data[dst + 2] = value;
      }
  return { png: PNG.sync.write(atlas), entries };
}
export function ocr(png: Buffer): Word[] {
  const key = createHash("sha256").update(png).digest("hex"),
    cached = ocrCache.get(key);
  if (cached) return cached;
  const image = PNG.sync.read(png),
    atlas = invertedAtlas(image);
  const inverted = readOCR(atlas.png, "11", 1).flatMap((w) => {
    const cy = w.y + w.height / 2,
      cx = w.x + w.width / 2,
      r = atlas.entries.find(
        (e) =>
          cy >= e.atlasY &&
          cy < e.atlasY + e.height * e.scale &&
          cx >= 20 &&
          cx < 20 + e.width * e.scale,
      );
    return r
      ? [
          {
            ...w,
            x: r.x + (w.x - 20) / r.scale,
            y: r.y + (w.y - r.atlasY) / r.scale,
            width: w.width / r.scale,
            height: w.height / r.scale,
          },
        ]
      : [];
  });
  const candidates = [...readOCR(png, "11", 1), ...inverted];
  const seen = new Set<string>(),
    words: Word[] = [];
  for (const w of candidates) {
    const id =
      w.text.toLowerCase() +
      ":" +
      Math.round(w.x / 8) +
      ":" +
      Math.round(w.y / 8);
    if (seen.has(id)) continue;
    seen.add(id);
    words.push(pixelEvidence(image, w));
  }
  if (ocrCache.size >= 64) ocrCache.delete(ocrCache.keys().next().value!);
  const result = words.slice(0, 160);
  ocrCache.set(key, result);
  return result;
}
/** Blur captured screen pixels, not CSS pixels magnified again by root zoom. */
export function blurViewport(png: Buffer, sigma: number): Buffer {
  if (!Number.isFinite(sigma) || sigma < 0 || sigma > 8) throw new Error("Invalid viewport blur radius");
  if (sigma === 0) return png;
  const image = PNG.sync.read(png), radius = Math.ceil(sigma * 3);
  const kernel = Array.from({length: radius * 2 + 1}, (_,i) => Math.exp(-((i-radius)**2)/(2*sigma*sigma)));
  const total = kernel.reduce((a,b)=>a+b,0);
  const tmp = new Float32Array(image.data.length);
  for (let y=0;y<image.height;y++) for(let x=0;x<image.width;x++) for(let c=0;c<3;c++) {
    let value=0;
    for(let k=-radius;k<=radius;k++) value+=image.data[(y*image.width+Math.max(0,Math.min(image.width-1,x+k)))*4+c]*kernel[k+radius];
    tmp[(y*image.width+x)*4+c]=value/total;
  }
  for (let y=0;y<image.height;y++) for(let x=0;x<image.width;x++) for(let c=0;c<3;c++) {
    let value=0;
    for(let k=-radius;k<=radius;k++) value+=tmp[(Math.max(0,Math.min(image.height-1,y+k))*image.width+x)*4+c]*kernel[k+radius];
    image.data[(y*image.width+x)*4+c]=Math.round(value/total);
  }
  return PNG.sync.write(image);
}
export async function observe(
  page: Page,
  cdp: CDPSession,
  persona: PersonaId,
  config?: PanelConfig,
): Promise<{ observation: Observation; png?: Buffer }> {
  if (persona === "blind" || persona === "keyboard") {
    const items = await accessibility(cdp);
    return {
      observation:
        persona === "blind"
          ? { kind: "accessibility", items: items.slice(0, 180) }
          : {
              kind: "focus",
              items: items.filter((x) => x.states.focused).slice(-1),
            },
    };
  }
  let png: Buffer;
  try {
    png = await page.screenshot({ type: "png", timeout: 6000 });
  } catch (error) {
    // Navigation can transiently invalidate Chromium's screenshot surface.
    // Retry perception once; never substitute DOM text or replay an action.
    if (
      page.isClosed() ||
      !(error instanceof Error) ||
      !/Unable to capture screenshot|Execution context was destroyed|Cannot find context/i.test(
        error.message,
      )
    )
      throw error;
    await page
      .waitForLoadState("domcontentloaded", { timeout: 1000 })
      .catch(() => {});
    await page.waitForTimeout(150);
    png = await page.screenshot({ type: "png", timeout: 6000 });
  }
  if (persona === "low-vision") png = blurViewport(png, config?.blurPx ?? 0.5);
  const size = page.viewportSize()!;
  return {
    observation: {
      kind: "screenshot-ocr",
      regions:
        persona === "low-vision"
          ? undefined
          : darkRegions(PNG.sync.read(png)).map(({ x, y, width, height }) => ({
              x,
              y,
              width,
              height,
            })),
      words: ocr(png).filter(
        (w) =>
          persona !== "low-vision" ||
          (!w.phrase &&
            (w.contrast ?? 0) >= (config?.lowVisionMinContrast ?? 4.5)),
      ),
      ...size,
      note: persona === "low-vision"
        ? "OCR of the magnified viewport after screen-pixel Gaussian blur; no DOM targets. Unread text and icons may be missed."
        : "OCR of the actual viewport screenshot; no DOM targets. Unread text and icons may be missed.",
    },
    png,
  };
}
