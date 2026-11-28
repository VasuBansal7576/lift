import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import {
  parsePatchSpec,
  type PatchOp,
  type PatchSpec,
} from "../shared/patch-spec.ts";
import { contrastRatio, cssColorToRgb } from "../runtime/css-typed.js";
import { OllamaVisionProvider, gateModelAlt } from "./vision.ts";
import { imageContext } from "./alt-compose.ts";
import { captureImage } from "./image-capture.ts";
import { readImageText } from "./ocr.ts";
import { loadSecrets } from "./config.ts";
import { validateModelValue } from "./llm-schema.ts";
import type {
  ElementEvidence,
  FixerConfig,
  ScanSnapshot,
  PatchEvidence,
} from "./types.ts";
export const digest = (input: unknown) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");
// Mixing toward black/white changes lightness/saturation while retaining the RGB hue ordering.
export function improveContrast(
  fg: string,
  bg: string,
  min: number,
): string | null {
  const f = cssColorToRgb(fg),
    b = cssColorToRgb(bg);
  if (!f || !b || contrastRatio(f, b) >= min) return null;
  const options: { color: number[]; distance: number }[] = [];
  for (const end of [0, 255])
    for (let step = 1; step <= 100; step++) {
      const rgb = f.map((x) => Math.round(x + ((end - x) * step) / 100));
      if (contrastRatio(rgb, b) >= min) {
        options.push({
          color: rgb,
          distance: rgb.reduce((a, x, i) => a + (x - f[i]) ** 2, 0),
        });
        break;
      }
    }
  const best = options.sort((a, b) => a.distance - b.distance)[0];
  return best
    ? "#" + best.color.map((x) => x.toString(16).padStart(2, "0")).join("")
    : null;
}
function words(raw: string): string | null {
  const cleaned = raw
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/(?:^|[_-])(\d{2,}x\d{2,}|[a-f0-9]{12,})(?:[_-]|$)/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\b(?:img|image|photo|picture|icon)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !cleaned ||
    cleaned.length > 100 ||
    !/[a-zA-Z]{3}/.test(cleaned) ||
    /^(?:DSC|IMG|PXL)?\s*\d+$/i.test(cleaned)
  )
    return null;
  return cleaned;
}
export function destinationName(href?: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href);
    if (!["http:", "https:", "mailto:", "tel:"].includes(u.protocol))
      return null;
    if (u.protocol === "mailto:") return "Send email";
    if (u.protocol === "tel:") return "Call " + u.pathname;
    const target = words(
      decodeURIComponent(
        u.hash.slice(1) || u.pathname.split("/").filter(Boolean).pop() || "",
      ),
    );
    return target || (u.pathname === "/" ? `${u.hostname} home` : null);
  } catch {
    return null;
  }
}
export function contextualName(e: ElementEvidence): string | null {
  const icon = e.icon?.match(
    /(?:^|[-_# ])(search|menu|cart|close|next|previous|download|user|home|play|pause|expand|collapse)(?:$|[-_ ])/i,
  )?.[1];
  const candidates = [
    e.title,
    e.placeholder,
    icon,
    e.context,
    destinationName(e.href),
    e.input ? words(e.fieldName || "") : null,
  ];
  const candidate = candidates.find(
    (v) => v && v.length >= 2 && v.length <= 120 && !/[<>]/.test(v),
  );
  return candidate ? candidate.replace(/\s+/g, " ").trim() : null;
}
export function descriptiveWords(text: string, c: FixerConfig): string | null {
  const banned = new Set(c.altQualityPolicy.genericWords);
  const tokens = (
    text
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .match(/[\p{L}\p{M}\p{N}]+/gu) || []
  ).filter(
    (t) =>
      !/[\p{N}]/u.test(t) &&
      t.length >= 3 &&
      !banned.has(t) &&
      !/^[a-f0-9]{10,}$/i.test(t),
  );
  const nouns = tokens.filter((t) =>
    c.altQualityPolicy.descriptiveNouns.includes(t),
  );
  if (new Set(nouns).size < c.altQualityPolicy.minNouns) return null;
  return tokens.join(" ");
}
export function imageName(
  e: ElementEvidence,
  c: FixerConfig,
): { value: string; source: string; review: boolean } | null {
  let file = "";
  try {
    file = decodeURIComponent(new URL(e.src!).pathname.split("/").pop() || "");
  } catch {}
  const explicit = e.role === "presentation" || e.role === "none";
  const spacer =
    !e.href &&
    !e.figcaption &&
    !e.title &&
    e.width > 0 &&
    e.height > 0 &&
    e.width <= 8 &&
    e.height <= 8 &&
    /^(?:spacer|transparent|blank|shim|clear|pixel)(?:[._-]|$)/i.test(file);
  if (explicit || spacer)
    return {
      value: "",
      source: explicit
        ? "decorative: explicit presentational role"
        : "decorative: tiny named spacer with no link/caption",
      review: !explicit,
    };
  if (e.figcaption && descriptiveWords(e.figcaption, c))
    return { value: e.figcaption, source: "visible figcaption", review: false };
  if (e.title && descriptiveWords(e.title, c))
    return { value: e.title, source: "image title", review: false };
  const purpose = destinationName(e.href);
  if (purpose)
    return {
      value: purpose,
      source: "functional image link destination",
      review: true,
    };
  const name = descriptiveWords(file, c);
  if (name)
    return {
      value: name,
      source: "image filename (unverified; owner review required)",
      review: true,
    };
  if (e.context && e.context.length <= 120 && descriptiveWords(e.context, c))
    return {
      value: e.context,
      source: "adjacent visible text (unverified; owner review required)",
      review: true,
    };
  return null;
}
export function detectedLanguage(text: string, c: FixerConfig): string | null {
  if (text.length < 100) return null;
  const tokens = new Set(text.toLowerCase().match(/[\p{L}\p{M}]+/gu) || []);
  const ranked = Object.entries(c.languageDetection.lexicons)
    .map(([lang, words]) => ({
      lang,
      score: words.filter((w) => tokens.has(w)).length,
    }))
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.score >= c.languageDetection.minMatches &&
    ranked[0].score >= (ranked[1]?.score || 0) * c.languageDetection.minMargin
    ? ranked[0].lang
    : null;
}
export function fallbackOps(
  scan: ScanSnapshot,
  c: FixerConfig,
): { ops: PatchOp[]; pending: string[]; evidence: PatchEvidence[] } {
  const ops: PatchOp[] = [],
    pending: string[] = [],
    evidence: PatchEvidence[] = [];
  const attr = (
    selector: string,
    name: string,
    value: string,
    source: string,
    review = false,
  ) => {
    ops.push({ op: "setAttribute", selector, name, value });
    evidence.push({ selector, attribute: name, value, source, review });
  };
  if (!scan.lang && c.rules.lang) {
    const explicit = scan.languageHint.split(",")[0].trim();
    const lang =
      explicit ||
      detectedLanguage(scan.elements.map((e) => e.text).join(" "), c) ||
      "";
    if (/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(lang))
      attr(
        "html",
        "lang",
        lang,
        explicit
          ? "explicit content-language metadata"
          : "deterministic page-language word evidence (owner review)",
        !explicit,
      );
    else
      pending.push(
        "Page language missing: no explicit language evidence; model or owner required.",
      );
  }
  let keyboardRepairs = 0;
  for (const e of scan.elements) {
    // A non-native click target can become a named control only with explicit
    // author intent. The runtime still rejects structural/interactive hosts.
    if (c.rules.keyboard && e.named && e.activationHandler &&
        keyboardRepairs < c.keyboardRepairLimit && ["span", "div"].includes(e.tag) &&
        !e.role && e.title.trim() && e.title.length <= 100 && e.text.length <= 25) {
      const title = e.title.trim();
      const name = e.text.trim() && !title.includes(e.text.trim()) ? title + " " + e.text.trim() : title;
      attr(e.selector, "aria-label", name, "author title and visible text", false);
      ops.push({ op: "promoteToControl", selector: e.selector, as: "button" });
      keyboardRepairs++;
    }
    if (
      !e.named &&
      (e.input || ["button", "a"].includes(e.tag)) &&
      c.rules.labels
    ) {
      const name = contextualName(e);
      if (name)
        attr(
          e.selector,
          "aria-label",
          name,
          e.title
            ? "author title"
            : e.placeholder
              ? "placeholder"
              : e.icon
                ? "icon semantics"
                : e.context
                  ? "adjacent visible context"
                  : e.href
                    ? "link destination"
                    : "field identifier",
          !e.title && !e.placeholder,
        );
      else
        pending.push(
          `${e.selector}: no meaningful label context or destination`,
        );
    }
    if (c.rules.alt && e.redundantAlt)
      attr(e.selector, "alt", "", "decorative: exact duplicate of visible same-link text");
    if (c.rules.labels && e.mainCandidate)
      attr(e.selector, "role", "main", "unique heading and majority of page text in an unlandmarked container");
    if (c.rules.keyboard && e.hiddenFocusable)
      attr(e.selector, "aria-hidden", "false", "visible native focusable control hidden from accessibility tree");
    if (e.image && e.alt === null && c.rules.alt) {
      const name = imageName(e, c);
      if (name) attr(e.selector, "alt", name.value, name.source, name.review);
      else
        pending.push(
          `${e.selector}: needs description (UNFIXED): generic/unknown filename and insufficient descriptive evidence`,
        );
    }
    if (e.css && e.background && e.text && c.rules.contrast &&
      (!e.failedRules || e.failedRules.includes("color-contrast"))) {
      const color = improveContrast(e.color, e.background, c.contrastRatio);
      if (color)
        ops.push({
          op: "injectCSS",
          rules: [
            {
              selector: e.css,
              declarations: [
                { property: "color", value: color, important: true },
              ],
            },
          ],
        });
    }
    if (
      e.css &&
      c.rules.focus &&
      scan.findings.some(
        (f) =>
          f.rule === "focus-visible-review" &&
          (f.selector === e.selector ||
            f.selector === e.tag ||
            (e.id && f.selector === "#" + e.id)),
      ) &&
      (e.tabIndex >= 0 ||
        ["a", "button", "input", "select", "textarea"].includes(e.tag))
    ) {
      const bg = cssColorToRgb(e.background || ""),
        outside = cssColorToRgb(e.surroundingBackground || "");
      const options =
        bg && outside
          ? Array.from({ length: 256 }, (_, n) => ({
              n,
              ratio: Math.min(
                contrastRatio([n, n, n], bg),
                contrastRatio([n, n, n], outside),
              ),
            })).sort((a, b) => b.ratio - a.ratio)
          : [];
      const best = options[0];
      if (best && best.ratio >= c.focusMinContrast) {
        const color = "#" + best.n.toString(16).padStart(2, "0").repeat(3);
        ops.push({
          op: "injectCSS",
          rules: [
            {
              selector: { ...e.css, state: "focus-visible" },
              declarations: [
                { property: "outline-style", value: "solid" },
                { property: "outline-color", value: color },
                { property: "outline-width", value: "2px" },
                { property: "outline-offset", value: "2px" },
              ],
            },
          ],
        });
      } else
        pending.push(
          `${e.selector}: focus outline needs a human/two-colour source repair; no guarded single colour contrasts against both control and surroundings`,
        );
    }
    if (
      e.css &&
      c.rules.targets &&
      ["button", "input", "select"].includes(e.tag) &&
      Math.min(e.width, e.height) < c.targetSize
    )
      ops.push({
        op: "injectCSS",
        rules: [
          {
            selector: e.css,
            declarations: [
              { property: "min-width", value: `${c.targetSize}px` },
              { property: "min-height", value: `${c.targetSize}px` },
            ],
          },
        ],
      });
    if (
      c.rules.keyboard && e.named && e.activationHandler &&
      !ops.some(o => o.op === "promoteToControl" && o.selector === e.selector) &&
      keyboardRepairs < c.keyboardRepairLimit &&
      ["div", "span"].includes(e.tag) &&
      (!e.role || ["button", "link"].includes(e.role)) &&
      e.tabIndex < 0
    )
      { ops.push({ op: "promoteToControl", selector: e.selector, as: e.role === "link" ? "link" : "button" });
        keyboardRepairs++; }
  }
  return { ops, pending, evidence };
}
export async function writeSpec(
  page: Page,
  scan: ScanSnapshot,
  c: FixerConfig,
  cacheDir: string,
  sampleDir?: string,
) {
  loadSecrets();
  const key = process.env.GEMINI_API_KEY;
  const { ops, pending, evidence } = fallbackOps(scan, c);
  if (scan.findings.some(f => /duplicate-id/.test(f.rule)))
    pending.push("Duplicate ids need source repair: external CSS, scripts and IDREF consumers cannot be proven safe by a read-only DOM scan.");
  let calls = 0,
    used = 0,
    quotaExhausted = false;
  let unavailableStatus: number | undefined;
  mkdirSync(cacheDir, { recursive: true });
  const call = async (
    kind: "context" | "imageBatch",
    parts: unknown[],
    prompt: string,
  ) => {
    const cache = join(
      cacheDir,
      digest({ model: c.gemini.model, prompt, parts }) + ".json",
    );
    if (existsSync(cache)) {
      const value = JSON.parse(readFileSync(cache, "utf8"));
      validateModelValue(value, kind);
      return value;
    }
    if (
      !key ||
      !c.gemini.enabled ||
      calls >= c.gemini.maxCalls ||
      quotaExhausted
    )
      throw new Error("Model unavailable or per-page call budget reached");
    calls++;
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${c.gemini.model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(c.gemini.timeoutMs),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, ...parts] }],
          generationConfig: {
            temperature: 0,
            ...(c.gemini.model.startsWith("gemma-")
              ? {}
              : { responseMimeType: "application/json" }),
            maxOutputTokens: c.gemini.maxOutputTokens,
          },
        }),
      },
    );
    if ([429, 503].includes(response.status)) {
      quotaExhausted = true;
      unavailableStatus = response.status;
    }
    if (!response.ok)
      throw new Error(
        `Model HTTP ${response.status}; labelled deterministic fallback retained`,
      );
    let value: any;
    try {
      const data = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("") || "null";
      value = JSON.parse(
        text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1"),
      );
      validateModelValue(value, kind);
    } catch {
      quotaExhausted = true;
      unavailableStatus = 200;
      throw new Error(
        "Model response failed JSON/schema validation; labelled rules retained",
      );
    }
    writeFileSync(cache, JSON.stringify(value));
    return value;
  };
  const set = (
    e: ElementEvidence | string,
    name: string,
    value: string,
    source: string,
    review: boolean,
  ) => {
    const selector = typeof e === "string" ? e : e.selector;
    for (let i = ops.length - 1; i >= 0; i--) {
      const o = ops[i];
      if (o.op === "setAttribute" && o.selector === selector && o.name === name)
        ops.splice(i, 1);
    }
    for (let i = evidence.length - 1; i >= 0; i--)
      if (evidence[i].selector === selector && evidence[i].attribute === name)
        evidence.splice(i, 1);
    ops.push({ op: "setAttribute", selector, name, value });
    evidence.push({ selector, attribute: name, value, source, review });
    used++;
  };
  // OCR sees the rendered pixels and can name image-only links even when the model is unavailable.
  for (const e of scan.elements
    .filter(
      (e) =>
        c.rules.alt && e.image && e.alt === null && e.imageLoaded && e.href,
    )
    .slice(0, c.ocr.maxImages)) {
    const text = await readImageText(page, e, c);
    if (text)
      set(
        e,
        "alt",
        text,
        "OCR: visible text from actual functional image",
        true,
      );
    if (c.ocr.enabled) await page.waitForTimeout(c.ocr.intervalMs);
  }
  const samples: NonNullable<import("./types.ts").SiteResult["visionSamples"]> =
    [];
  const local = new OllamaVisionProvider(c, join(cacheDir, "local"));
  const captures = new Map<string, Promise<Buffer>>();
  const imageBytes = (e: ElementEvidence) => {
    if (!captures.has(e.selector))
      captures.set(e.selector, captureImage(page, e, c));
    return captures.get(e.selector)!;
  };
  const rankProvider = (name: string) =>
    c.vision.order.indexOf(name as (typeof c.vision.order)[number]);
  const existing = (e: ElementEvidence) =>
    evidence.find((p) => p.selector === e.selector && p.attribute === "alt");
  const sourceProvider = (source: string) =>
    source.startsWith("model (local)")
      ? "local"
      : source.startsWith(c.gemini.model + ":")
        ? "gemini"
        : "rules";
  const chosenProvider = new Map<string, string>();
  const shouldTry = (e: ElementEvidence, provider: string) =>
    !existing(e) ||
    rankProvider(provider) <
      rankProvider(
        chosenProvider.get(e.selector) || sourceProvider(existing(e)!.source),
      );
  const localRun = async () => {
    if (!c.rules.alt || !c.vision.local.enabled) return;
    for (const e of scan.elements.filter(
      (e) =>
        e.image &&
        e.imageLoaded &&
        e.alt === null &&
        !imageName(e, c)?.source.startsWith("decorative:") &&
        shouldTry(e, "local"),
    ).slice(0, c.vision.maxImages)) {
      try {
        const image = await imageBytes(e);
        const ocr =
          evidence.find(
            (p) =>
              p.selector === e.selector &&
              p.attribute === "alt" &&
              p.source.startsWith("OCR:"),
          )?.value ||
          (await readImageText(page, e, c, true)) ||
          "";
        const description = await local.describe(image, {
          ocr,
          ...imageContext(e, e.href ? destinationName(e.href) : null),
        });
        const file =
          "alt-sample-" + description.imageHash.slice(0, 20) + ".png";
        if (sampleDir) writeFileSync(join(sampleDir, file), image);
        samples.push({
          selector: e.selector,
          image: file,
          alt: description.text || description.proposal || "",
          source: description.source,
          accepted: !!description.text || !!description.decorative,
          reason: description.rejection,
        });
        if (description.text || description.decorative) {
          chosenProvider.set(e.selector, "local");
          set(
            e,
            "alt",
            description.text,
            description.altSource || description.source,
            true,
          );
        } else
          pending.push(
            `${e.selector}: local model caption rejected (${description.rejection}); next provider or needs description`,
          );
      } catch (error) {
        pending.push(
          `${e.selector}: local vision failed (${error instanceof Error ? error.message : "unknown"}); next provider or needs description`,
        );
      }
    }
  };
  if (rankProvider("local") < rankProvider("gemini")) await localRun();
  if (c.gemini.enabled && key) {
    const candidates = scan.elements
      .filter((e) => !e.named && (e.input || ["button", "a"].includes(e.tag)))
      .filter(
        (e) =>
          !scan.elements.some(
            (img) =>
              img.image &&
              img.anchorSelector === e.selector &&
              evidence.some(
                (p) =>
                  p.attribute === "alt" &&
                  p.selector === img.selector &&
                  p.value.trim(),
              ),
          ),
      )
      .slice(0, 20);
    if (
      (!scan.lang &&
        !ops.some((o) => o.op === "setAttribute" && o.name === "lang")) ||
      candidates.some(
        (e) =>
          !ops.some(
            (o) =>
              o.op === "setAttribute" &&
              o.selector === e.selector &&
              o.name === "aria-label",
          ),
      )
    )
      try {
        const raw = await call(
          "context",
          [
            {
              text: JSON.stringify({
                sample: scan.elements
                  .map((e) => e.text)
                  .filter(Boolean)
                  .join(" ")
                  .slice(0, 5000),
                controls: candidates.map((e, i) => ({
                  selector: String(i),
                  context: e.context,
                  placeholder: e.placeholder,
                  title: e.title,
                })),
              }),
            },
          ],
          c.gemini.contextPrompt,
        );
        if (!scan.lang && c.rules.lang && raw.lang)
          set(
            "html",
            "lang",
            raw.lang,
            `${c.gemini.model}: page text language`,
            true,
          );
        if (c.rules.labels)
          for (const label of raw.labels) {
            const e = candidates[Number(label.selector)];
            if (
              e &&
              [e.title, e.placeholder, e.context]
                .join(" ")
                .toLowerCase()
                .includes(label.text.toLowerCase())
            )
              set(
                e,
                "aria-label",
                label.text,
                `${c.gemini.model}: copied visible context`,
                true,
              );
          }
      } catch (error) {
        pending.push(
          `Model context: ${error instanceof Error ? error.message : "failed"}`,
        );
      }
    const images = scan.elements
      .filter(
        (e) =>
          e.image &&
          e.imageLoaded &&
          e.alt === null &&
          shouldTry(e, "gemini") &&
          !imageName(e, c)?.source.startsWith("decorative:"),
      )
      .sort((a, b) => b.width * b.height - a.width * a.height);
    if (c.rules.alt && !quotaExhausted)
      for (
        let offset = 0;
        offset < images.length;
        offset += c.gemini.imagesPerBatch
      ) {
        const batch = images.slice(offset, offset + c.gemini.imagesPerBatch),
          parts: unknown[] = [];
        const sent = new Map<string, ElementEvidence>();
        for (const [i, e] of batch.entries())
          try {
            const bytes = await imageBytes(e);
            const id = String(i);
            sent.set(id, e);
            parts.push(
              {
                text: JSON.stringify({
                  id,
                  context: e.figcaption || e.context,
                  link: e.href,
                  src: e.src,
                  lang: scan.lang,
                  width: e.naturalWidth,
                  height: e.naturalHeight,
                }),
              },
              {
                inlineData: {
                  mimeType: "image/png",
                  data: bytes.toString("base64"),
                },
              },
            );
          } catch {
            pending.push(`${e.selector}: rendered image unavailable for model`);
          }
        if (!sent.size) continue;
        try {
          const raw = await call("imageBatch", parts, c.gemini.prompt);
          const seen = new Set<string>();
          for (const item of raw.images) {
            if (seen.has(item.id) || !sent.has(item.id))
              throw new Error("Duplicate or unknown image response id");
            seen.add(item.id);
          }
          if (seen.size < sent.size)
            pending.push(
              `${sent.size - seen.size} batch image ids omitted; labelled fallbacks retained`,
            );
          for (const item of raw.images) {
            const e = sent.get(item.id);
            if (
              e &&
              item.decorative &&
              !imageName(e, c)?.source.startsWith("decorative:")
            ) {
              pending.push(
                `${e.selector}: needs description (UNFIXED); model-only decorative proposal requires human confirmation`,
              );
              continue;
            }
            if (
              e &&
              !item.decorative &&
              typeof item.alt === "string" &&
              !item.alt
                .toLowerCase()
                .match(/[\p{L}\p{M}]+/gu)
                ?.some(
                  (t: string) =>
                    t.length >= 3 &&
                    !c.altQualityPolicy.genericWords.includes(t),
                )
            ) {
              pending.push(
                `${e.selector}: needs description (UNFIXED); generic model description rejected`,
              );
              continue;
            }
            if (e && !item.decorative && typeof item.alt === "string") {
              const ocr =
                evidence.find(
                  (p) =>
                    p.selector === e.selector && p.source.startsWith("OCR:"),
                )?.value ||
                (await readImageText(page, e, c, true)) ||
                "";
              const quality = gateModelAlt(
                item.alt,
                c,
                ocr,
                imageContext(e, e.href ? destinationName(e.href) : null),
              );
              if (quality.text === null) {
                pending.push(
                  `${e.selector}: cloud caption rejected (${quality.reason}); next provider or needs description`,
                );
                continue;
              }
              item.alt = quality.text;
              item.altSource = quality.source;
            }
            if (e && (item.decorative || typeof item.alt === "string"))
              set(
                e,
                "alt",
                item.decorative ? "" : item.alt,
                item.altSource ||
                  `${c.gemini.model}: actual rendered image${item.decorative ? " (decorative)" : ""}`,
                true,
              );
          }
        } catch (error) {
          pending.push(
            `Image batch: ${error instanceof Error ? error.message : "failed"}; context/filename fallbacks retained`,
          );
        }
        if (quotaExhausted || calls >= c.gemini.maxCalls) break;
      }
  }
  if (rankProvider("local") > rankProvider("gemini")) await localRun();
  if (quotaExhausted)
    pending.push(
      unavailableStatus === 429
        ? "Model free quota returned HTTP 429; remaining calls skipped. No paid fallback."
        : unavailableStatus === 503
          ? "Model service returned HTTP 503; remaining calls skipped, labelled rules retained. No paid fallback."
          : "Model response failed JSON/schema validation; remaining calls skipped, labelled rules retained.",
    );
  const rank = (o: PatchOp) =>
    o.op === "setAttribute"
      ? 0
      : o.op === "injectCSS" &&
          o.rules.some((r) =>
            r.declarations.some((d) => d.property === "color"),
          )
        ? 1
        : o.op === "injectCSS"
          ? 3
          : 2;
  ops.sort((a, b) => rank(a) - rank(b));
  const unique = [
    ...new Map(ops.map((op) => [JSON.stringify(op), op])).values(),
  ];
  if (unique.length > c.maxPatches)
    pending.push(
      `${unique.length - c.maxPatches} candidate operations exceed configured/runtime patch budget`,
    );
  const selected = unique.slice(0, c.maxPatches);
  // A synthesized control name and its promotion are a dependency pair. Never
  // truncate a budget between them and leave aria-label on a generic container.
  const budgeted = selected.filter(op => {
    if (op.op !== "setAttribute" || !["aria-label", "aria-labelledby"].includes(op.name)) return true;
    const paired = unique.some(other => other.op === "promoteToControl" && other.selector === op.selector);
    const retained = selected.some(other => other.op === "promoteToControl" && other.selector === op.selector);
    if (paired && !retained) pending.push(`${op.selector}: name/promotion pair exceeds patch budget; both withheld`);
    return !paired || retained;
  });
  const spec: PatchSpec = {
    id: `url-${digest({ url: page.url(), ops: budgeted }).slice(0, 20)}`,
    version: 0,
    scope: {
      pathname: new URL(page.url()).pathname,
      search: new URL(page.url()).search,
    },
    ops: [],
  };
  const rejected: string[] = [];
  for (const op of budgeted) {
    const p = parsePatchSpec({ ...spec, ops: [op] });
    if (p.ok) {
      const clean = p.spec.ops[0];
      if (clean.op === "injectCSS") delete clean.css;
      spec.ops.push(clean);
    } else rejected.push(JSON.stringify(op) + ": " + p.error);
  }
  return {
    spec,
    pending,
    rejected,
    evidence,
    visionSamples: samples,
    llmCalls: calls + local.calls,
    writer:
      [
        ...new Set(
          evidence
            .filter(
              (e) =>
                e.source.startsWith("model (local)") ||
                e.source.startsWith(c.gemini.model + ":"),
            )
            .map((e) =>
              e.source.startsWith("model (local)")
                ? "local VLM " + c.vision.local.model
                : c.gemini.model,
            ),
        ),
      ].join(" + ") ||
      (evidence.some((e) => e.source.startsWith("OCR:"))
        ? "actual-image OCR + labelled deterministic rules"
        : "labelled deterministic rules; no validated model captions"),
  };
}
