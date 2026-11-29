/**
 * Deterministic colour measurement from pixels. No model is involved.
 *
 * Pipeline: downscale → sRGB to CIE Lab → decide greyscale or colour → k-means (k = 5, deterministic
 * seeding) → merge near-duplicate clusters → drop tiny ones → name each cluster from a fixed table of
 * 30 CSS-like colours with light/dark modifiers → report the top 2–3 with approximate shares.
 *
 * Works on any RGBA buffer, so the same code runs in the service worker and in the offline eval.
 */

export const MEASURE_PREFIX = "Measured from the image's pixels:";
export const WHOLE_IMAGE_NOTE = "This describes the whole image, not one object.";

export interface RGBA {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

/** Reference colours. Names are plain English; lightness modifiers are added from measured Lab L*. */
export const COLOUR_NAMES: readonly [string, number, number, number][] = [
  ["black", 0, 0, 0],
  ["grey", 128, 128, 128],
  ["white", 255, 255, 255],
  ["silver", 192, 192, 192],
  ["red", 220, 20, 20],
  ["maroon", 128, 0, 0],
  ["orange", 255, 140, 0],
  ["yellow", 250, 220, 0],
  ["gold", 212, 175, 55],
  ["brown", 140, 80, 40],
  ["tan", 210, 180, 140],
  ["beige", 235, 220, 190],
  ["khaki", 195, 190, 120],
  ["olive", 110, 120, 40],
  ["green", 30, 140, 50],
  ["lime", 140, 220, 60],
  ["teal", 0, 128, 128],
  ["turquoise", 64, 224, 208],
  ["cyan", 0, 200, 220],
  ["blue", 30, 80, 220],
  ["navy", 0, 0, 128],
  ["indigo", 75, 0, 130],
  ["purple", 120, 40, 160],
  ["violet", 150, 80, 200],
  ["magenta", 220, 0, 160],
  ["pink", 255, 150, 190],
  ["lavender", 200, 180, 230],
  ["coral", 255, 127, 80],
  ["salmon", 250, 128, 114],
  ["peach", 255, 218, 185],
];

/** Chroma (Lab C*) at or above which a pixel counts as coloured rather than neutral. */
export const CHROMA_THRESHOLD = 12;
/** Share of coloured pixels below which the image is reported as greyscale. */
export const GREYSCALE_SHARE = 0.03;
/** Cluster groups below this share are dropped as noise. */
export const MIN_GROUP_SHARE = 0.03;
/**
 * A cluster is named as a colour only when its centroid is clearly saturated (HSV saturation). HSV rather
 * than Lab chroma, because dark saturated colours such as dark green have a small Lab chroma.
 */
export const ACCENT_SATURATION = 0.25;
/** Lab ΔE below which two clusters are the same colour for reporting. */
export const MERGE_DELTA_E = 10;

type Lab = [number, number, number];

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  const X = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
  const Y = R * 0.2126729 + G * 0.7151522 + B * 0.072175;
  const Z = (R * 0.0193339 + G * 0.119192 + B * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const chroma = (lab: Lab) => Math.hypot(lab[1], lab[2]);
const deltaE = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Box-average downscale so the longest side is at most max. Alpha-weighted, transparent pixels skipped later. */
export function downscaleRGBA(img: RGBA, max: number): RGBA {
  const scale = Math.min(1, max / Math.max(img.width, img.height, 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * img.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / w));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = y0; sy < y1; sy++)
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * img.width + sx) * 4;
          r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; a += img.data[i + 3]; n++;
        }
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
    }
  }
  return { data: out, width: w, height: h };
}

/** Name for a neutral (low-chroma) colour, from lightness alone. */
export function neutralName(L: number): string {
  if (L < 22) return "black";
  if (L < 45) return "dark grey";
  if (L < 70) return "grey";
  if (L < 88) return "light grey";
  return "white";
}

function labToRgb(lab: Lab): [number, number, number] {
  const fy = (lab[0] + 16) / 116, fx = fy + lab[1] / 500, fz = fy - lab[2] / 200;
  const finv = (t: number) => (t > 6 / 29 ? t * t * t : (108 / 841) * (t - 4 / 29));
  const X = 0.95047 * finv(fx), Y = finv(fy), Z = 1.08883 * finv(fz);
  const lin = [
    3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 * Y + 0.041556 * Z,
    0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z,
  ];
  const gamma = (v: number) => {
    const c = Math.min(1, Math.max(0, v));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  };
  return [gamma(lin[0]), gamma(lin[1]), gamma(lin[2])];
}

/** HSV hue (0–360), saturation and value of an sRGB colour. */
export function hsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max / 255 };
}

/**
 * Nearest table name by hue and saturation, ignoring lightness (the lightness modifier is applied separately,
 * so "light blue" stays blue rather than matching a pastel name). Neutral names are excluded here.
 */
export function nearestHueName(r: number, g: number, b: number): string {
  const c = hsv(r, g, b);
  let best = "red", bestD = Infinity;
  for (const [name, rr, gg, bb] of COLOUR_NAMES) {
    if (name === "black" || name === "grey" || name === "white" || name === "silver") continue;
    const ref = hsv(rr, gg, bb);
    const dh = Math.min(Math.abs(c.h - ref.h), 360 - Math.abs(c.h - ref.h));
    const d = dh / 30 + Math.abs(c.s - ref.s) * 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

/** Chromatic name with light/dark modifiers from the cluster's lightness L*. */
export function chromaticName(lab: Lab): string {
  const [r, g, b] = labToRgb(lab);
  const best = nearestHueName(r, g, b);
  const L = lab[0];
  const saturation = hsv(r, g, b).s;
  const inherentlyLight = ["pink", "beige", "lavender", "tan", "khaki", "peach", "salmon"];
  const inherentlyDark = ["navy", "maroon", "indigo", "olive", "teal", "brown"];
  // "light" marks a pastel (low saturation), so a bright saturated yellow stays "yellow".
  if (L >= 72 && saturation < 0.6 && !inherentlyLight.includes(best)) return `light ${best}`;
  if (L <= 28 && !inherentlyDark.includes(best)) return `dark ${best}`;
  return best;
}

export function nameFor(lab: Lab): string {
  return chroma(lab) < CHROMA_THRESHOLD ? neutralName(lab[0]) : chromaticName(lab);
}

/** Deterministic k-means in Lab. Seeds are spread evenly along the lightness order, so no randomness is involved. */
export function kmeans(points: Lab[], k: number, iterations = 12): { centre: Lab; count: number }[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  let centres: Lab[] = [];
  for (let i = 0; i < k; i++) centres.push(sorted[Math.floor(((i + 0.5) * sorted.length) / k)]);
  let counts = new Array(k).fill(0);
  for (let it = 0; it < iterations; it++) {
    const sums = centres.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);
    for (const p of points) {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = deltaE(p, centres[c]);
        if (d < bd) {
          bd = d;
          bi = c;
        }
      }
      counts[bi]++;
      sums[bi][0] += p[0];
      sums[bi][1] += p[1];
      sums[bi][2] += p[2];
    }
    centres = centres.map((c, i) =>
      counts[i] ? ([sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]] as Lab) : c,
    );
  }
  return centres.map((centre, i) => ({ centre, count: counts[i] })).filter((c) => c.count > 0);
}

export interface ColourGroup {
  name: string;
  share: number; // 0..1
}

export interface ColourReport {
  greyscale: boolean;
  groups: ColourGroup[];
  /** Share of pixels considered at all (opaque). 0 means nothing could be measured. */
  measured: number;
}

const round5 = (share: number) => Math.max(5, Math.round((share * 100) / 5) * 5);

export function measureColours(input: RGBA): ColourReport {
  const small = downscaleRGBA(input, 64);
  const labs: Lab[] = [];
  for (let i = 0; i < small.data.length; i += 4) {
    if (small.data[i + 3] < 128) continue;
    labs.push(rgbToLab(small.data[i], small.data[i + 1], small.data[i + 2]));
  }
  if (labs.length === 0) return { greyscale: true, groups: [], measured: 0 };
  const total = labs.length;

  // Neutral pixels form one group, named from their mean lightness. Shares stay relative to all pixels.
  const neutral = labs.filter((lab) => chroma(lab) < CHROMA_THRESHOLD);
  const chromatic = labs.filter((lab) => chroma(lab) >= CHROMA_THRESHOLD);
  const greyscale = chromatic.length / total < GREYSCALE_SHARE;

  // Accent colours are clustered on their own, so a small red object is not swallowed by the background.
  const k = greyscale ? 0 : chromatic.length / total > 0.5 ? 5 : 4;
  const clusters = k ? kmeans(chromatic, k) : [];

  const byName = new Map<string, number>();
  let neutralCount = neutral.length;
  const neutralL: number[] = neutral.map((lab) => lab[0]);
  for (const c of clusters) {
    const share = c.count / total;
    if (share < MIN_GROUP_SHARE) continue;
    const [cr, cg, cb] = labToRgb(c.centre);
    if (hsv(cr, cg, cb).s < ACCENT_SATURATION) {
      // Faintly tinted pixels are neutral for reporting, so a grey photo is not called peach.
      neutralCount += c.count;
      for (let i = 0; i < c.count; i++) neutralL.push(c.centre[0]);
      continue;
    }
    const name = nameFor(c.centre);
    byName.set(name, (byName.get(name) ?? 0) + share);
  }
  if (neutralCount) {
    const meanL = neutralL.reduce((sum, l) => sum + l, 0) / neutralL.length;
    byName.set(neutralName(meanL), (byName.get(neutralName(meanL)) ?? 0) + neutralCount / total);
  }
  // Drop tiny neutral noise, then keep the top three.
  const groups = [...byName.entries()]
    .filter(([, share]) => share >= MIN_GROUP_SHARE)
    .map(([name, share]) => ({ name, share }))
    .sort((a, b) => b.share - a.share)
    .slice(0, 3);
  return { greyscale, groups, measured: total / (small.width * small.height) };
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

/** The sentence a user hears and reads, without the prefix. */
export function colourSentence(report: ColourReport): string {
  if (report.groups.length === 0) return "No visible pixels to measure.";
  const [top, ...rest] = report.groups;
  const pct = round5(top.share);
  const others = rest.length ? `, with ${listNames(rest.map((g) => g.name))}` : "";
  if (report.greyscale)
    return `Almost no colour: mostly ${top.name} (about ${pct}%)${others}.`;
  const lead = top.share >= 0.3 ? "Mostly" : "Mixed:";
  return `${lead} ${top.name} (about ${pct}%)${others}.`;
}

/** Colour words a typed question must contain to be measured rather than sent to the model. */
const COLOUR_WORD =
  /\b(colou?rs?|colou?red|red|orange|yellow|green|blue|navy|teal|cyan|turquoise|purple|violet|indigo|magenta|pink|brown|beige|tan|gold|silver|grey|gray|black|white|maroon|olive|lime|coral|salmon|lavender)\b/i;

export function isColourQuestion(question: string): boolean {
  return COLOUR_WORD.test(question);
}

/** "What colour is the bridge?" asks about one object, so the whole-image note is added. */
export function isObjectColourQuestion(question: string): boolean {
  if (!isColourQuestion(question)) return false;
  const m = question.match(/\bthe\s+([a-z]+)/i);
  if (!m) return false;
  return !/^(image|picture|photo|photograph|colou?r|colou?rs|colou?red|one|same)$/i.test(m[1]);
}

/** The always-shown cross-check line: top two colours of the whole image, measured from pixels. */
export function pixelCheckText(report: ColourReport, objectQuestion: boolean): string {
  const note = objectQuestion ? ` ${WHOLE_IMAGE_NOTE}` : "";
  if (report.groups.length === 0) return `Pixel check: no visible pixels (whole image).${note}`;
  const names = report.groups.slice(0, 2).map((g) => g.name).join(", ");
  return `Pixel check: mostly ${names} (whole image).${note}`;
}

/** Colour words a model answer can use. Neutral words are split out for the greyscale test. */
const CHROMATIC_WORD =
  /\b(red|orange|yellow|gold|green|lime|olive|teal|turquoise|cyan|blue|navy|indigo|purple|violet|magenta|pink|lavender|coral|salmon|peach|brown|tan|beige|khaki|maroon)\b/i;
const GREYSCALE_CLAIM = /\b(black and white|black-and-white|grayscale|greyscale|monochrome)\b/i;

/**
 * True when the model's colour answer and the pixels clearly disagree:
 * - the model says black and white (or greyscale) but the pixels carry real colour, or
 * - the model names a chromatic colour but the pixels are almost entirely neutral.
 */
export function disagreesWithPixels(answer: string, report: ColourReport): boolean {
  if (report.groups.length === 0) return false;
  const chromaticShare = report.groups
    .filter((g) => CHROMATIC_NAME_TEST.test(g.name))
    .reduce((sum, g) => sum + g.share, 0);
  if (GREYSCALE_CLAIM.test(answer) && chromaticShare >= 0.1) return true;
  if (CHROMATIC_WORD.test(answer) && report.greyscale) return true;
  return false;
}
const CHROMATIC_NAME_TEST = /^(light |dark )?(red|orange|yellow|gold|green|lime|olive|teal|turquoise|cyan|blue|navy|indigo|purple|violet|magenta|pink|lavender|coral|salmon|peach|brown|tan|beige|khaki|maroon)$/;
