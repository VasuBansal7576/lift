import {
  identifyLanguage,
  documentLanguageText,
  languageCode,
  baseLanguage,
  languageMatches,
  elementLanguage,
  repairLanguageMatches,
} from "./languages/core.ts";
import type { PatchOp } from "../shared/patch-spec.ts";
import { contrastRatio, cssColorToRgb } from "../runtime/css-typed.js";
import type {
  ElementEvidence,
  FixerConfig,
  ScanSnapshot,
  PatchEvidence,
} from "./types.ts";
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
  for (const end of [0, 255]) {
    const mixed = (step: number) =>
      f.map((x) => Math.round(x + ((end - x) * step) / 100));
    if (contrastRatio(mixed(100), b) < min) continue;
    // Starting contrast fails. Moving every channel toward one endpoint exits
    // the failing luminance interval only once; find the same first integer step.
    let low = 1,
      high = 100;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (contrastRatio(mixed(middle), b) >= min) high = middle;
      else low = middle + 1;
    }
    const rgb = mixed(low);
    options.push({
      color: rgb,
      distance: rgb.reduce((a, x, i) => a + (x - f[i]) ** 2, 0),
    });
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
/** Literal author descriptions do not require an English noun dictionary. */
export function knownEnglishCaption(
  text: string,
  target: string | null,
  c: FixerConfig,
): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  return (
    baseLanguage(target) === "en" &&
    words.length >= 2 &&
    words.every(
      (w) =>
        /^[a-z]+$/.test(w) &&
        (c.altQualityPolicy.descriptiveNouns.includes(w) ||
          c.vision.nonDescriptiveWords.includes(w)),
    )
  );
}
export function authorCaption(text: string, c: FixerConfig): boolean {
  const words = (text.match(/[\p{L}\p{M}]+/gu) || []).filter(
    (w) => !c.altQualityPolicy.genericWords.includes(w.toLowerCase()),
  );
  return (
    text.trim().length <= c.vision.maxAltChars &&
    !/[<>]|(?:\.\.\.|…)\s*$/.test(text) &&
    words.join("").length >= 8 &&
    (words.length >= 2 ||
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text))
  );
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
  if (
    e.figcaption &&
    (descriptiveWords(e.figcaption, c) || authorCaption(e.figcaption, c))
  )
    return { value: e.figcaption, source: "visible figcaption", review: false };
  if (e.title && (descriptiveWords(e.title, c) || authorCaption(e.title, c)))
    return { value: e.title, source: "image title", review: false };
  if (e.href && e.purposeText && authorCaption(e.purposeText, c))
    return {
      value: e.purposeText,
      source: "functional image: author link or matching-destination headline",
      review: true,
    };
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
  return identifyLanguage(text).language;
}
export function fallbackOps(
  scan: ScanSnapshot,
  c: FixerConfig,
  satisfied: ReadonlySet<string> = new Set(),
  options: { deferLanguageGate?: boolean } = {},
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
    if (satisfied.has(selector + "|" + name)) return;
    if (
      !options.deferLanguageGate &&
      ["alt", "aria-label", "title"].includes(name) &&
      value
    ) {
      const e = scan.elements.find((e) => e.selector === selector);
      const target =
        e && elementLanguage(e, { ...scan, language: documentLanguage });
      const copied =
        !!e &&
        [
          e.title,
          e.placeholder,
          e.context,
          e.text,
          e.figcaption,
          e.purposeText,
          e.linkText,
          e.productName,
          e.title && e.text ? e.title + " " + e.text : "",
        ].some((t) => t && t.includes(value));
      if (
        !repairLanguageMatches(
          value,
          target || null,
          identifyLanguage(value, 12),
          copied || (baseLanguage(target)==="en" && /^[\x20-\x7e]+$/.test(value)),
        )
      ) {
        pending.push(
          `${selector}: ${name} withheld; language unverified or differs from element (${target || "unknown"})`,
        );
        return;
      }
    }
    ops.push({ op: "setAttribute", selector, name, value });
    evidence.push({ selector, attribute: name, value, source, review });
  };
  const documentLanguage =
    scan.language ||
    identifyLanguage(
      documentLanguageText(scan),
    );
  if (c.rules.lang) {
    const inferred = documentLanguage.language;
    if (inferred && !languageMatches(scan.lang, inferred))
      attr(
        "html",
        "lang",
        inferred,
        `${documentLanguage.provider}: high-confidence document language`,
        true,
      );
    else if (!inferred && !languageCode(scan.lang))
      pending.push(
        "Page language missing or invalid: uncertain language identification; owner review required.",
      );
    for (const e of scan.elements) {
      const lang = e.language?.language;
      if (
        lang &&
        e.text &&
        !["html", "body", "div", "main", "article", "section"].includes(
          e.tag,
        ) &&
        !languageMatches(
          e.langIsDocument === false ? e.lang : inferred || scan.lang,
          lang,
        )
      )
        attr(
          e.selector,
          "lang",
          lang,
          `${e.language!.provider}: foreign-language text block`,
          true,
        );
      if (e.language && e.language.scripts.length > 1 && !e.language.reliable)
        pending.push(
          `${e.selector}: mixed-script passage needs owner review; no guessed span language`,
        );
    }
  }
  if (
    c.rules.lang &&
    !documentLanguage.reliable &&
    documentLanguage.candidate &&
    scan.lang &&
    baseLanguage(documentLanguage.candidate) !== baseLanguage(scan.lang)
  )
    pending.push(
      `Declared page language ${scan.lang} disagrees with uncertain ${documentLanguage.provider} candidate ${documentLanguage.candidate}; owner review required.`,
    );
  let keyboardRepairs = 0;
  for (const e of scan.elements) {
    // A non-native click target can become a named control only with explicit
    // author intent. The runtime still rejects structural/interactive hosts.
    if (
      c.rules.keyboard &&
      e.named &&
      e.activationHandler &&
      keyboardRepairs < c.keyboardRepairLimit &&
      ["span", "div"].includes(e.tag) &&
      !e.role &&
      e.title.trim() &&
      e.title.length <= 100 &&
      e.text.length <= 25
    ) {
      const title = e.title.trim();
      const name =
        e.text.trim() && !title.includes(e.text.trim())
          ? title + " " + e.text.trim()
          : title;
      attr(
        e.selector,
        "aria-label",
        name,
        "author title and visible text",
        false,
      );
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
      attr(
        e.selector,
        "alt",
        "",
        "decorative: exact duplicate of visible same-control text",
      );
    if (c.rules.labels && e.mainCandidate)
      attr(
        e.selector,
        "role",
        "main",
        "unique heading and majority of page text in an unlandmarked container",
      );
    if (c.rules.keyboard && e.hiddenFocusable)
      attr(
        e.selector,
        "aria-hidden",
        "false",
        "visible native focusable control hidden from accessibility tree",
      );
    if (e.image && e.alt === null && c.rules.alt) {
      const name = imageName(e, c);
      if (name) attr(e.selector, "alt", name.value, name.source, name.review);
      else
        pending.push(
          `${e.selector}: needs description (UNFIXED): generic/unknown filename and insufficient descriptive evidence`,
        );
    }
    if (
      e.css &&
      e.background &&
      e.text &&
      c.rules.contrast &&
      !satisfied.has(e.selector + "|color") &&
      (!e.failedRules || e.failedRules.includes("color-contrast"))
    ) {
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
      c.rules.keyboard &&
      e.named &&
      e.activationHandler &&
      !ops.some(
        (o) => o.op === "promoteToControl" && o.selector === e.selector,
      ) &&
      keyboardRepairs < c.keyboardRepairLimit &&
      ["div", "span"].includes(e.tag) &&
      (!e.role || ["button", "link"].includes(e.role)) &&
      e.tabIndex < 0
    ) {
      ops.push({
        op: "promoteToControl",
        selector: e.selector,
        as: e.role === "link" ? "link" : "button",
      });
      keyboardRepairs++;
    }
  }
  return { ops, pending, evidence };
}

/** Keep synthesized names coupled to their promotion at every consumer's budget boundary. */
export function limitRepairOps(
  ops: PatchOp[],
  limit: number,
  pending: string[] = [],
): PatchOp[] {
  const selected = ops.slice(0, limit);
  return selected.filter((op) => {
    if (
      op.op !== "setAttribute" ||
      !["aria-label", "aria-labelledby"].includes(op.name)
    )
      return true;
    const paired = ops.some(
      (other) =>
        other.op === "promoteToControl" && other.selector === op.selector,
    );
    const retained = selected.some(
      (other) =>
        other.op === "promoteToControl" && other.selector === op.selector,
    );
    if (paired && !retained)
      pending.push(
        `${op.selector}: name/promotion pair exceeds patch budget; both withheld`,
      );
    return !paired || retained;
  });
}
