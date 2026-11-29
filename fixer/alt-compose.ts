import type { ElementEvidence } from "./types.ts";
export interface AltContext {
  language?: string;
  ocr?: string;
  purpose?: string;
  purposeSource?: string;
  linkText?: string;
  productName?: string;
  isLogo?: boolean;
  brand?: string;
  home?: boolean;
}
export function cleanCaption(raw: string): string {
  let text = raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^["']|["']$/g, "");
  for (let i = 0; i < 3; i++)
    text = text
      .replace(
        /^(?:(?:there (?:is|are)|this is)\s*|(?:in|shown in) (?:the|this) (?:image|picture|photo),?\s*|(?:the|this) (?:image|picture|photo(?:graph)?) (?:shows?|features?|presents?|depicts?)(?: a scene with)?\s*|(?:a )?close[- ]up (?:view |image |photo )?of\s*|(?:an? )?(?:image|picture|photo(?:graph)?) of\s*)/i,
        "",
      )
      .trim();
  text = text.replace(/[.!。]+$/, "").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : "";
}
export function cleanPurpose(raw: string, slug = false): string {
  return cleanCaption(
    (slug ? raw.replace(/[_-]+/g, " ").replace(/\s+\d{3,}$/, "") : raw)
      .replace(/\b(?:html?|php|aspx)\b/gi, "")
      .replace(/\s+/g, " "),
  );
}
export function imageContext(
  e: ElementEvidence,
  destination?: string | null,
): AltContext {
  let home = false;
  try {
    home = /\/(?:index|home)?(?:\.[a-z]+)?\/?$/i.test(
      new URL(e.href || "").pathname,
    );
  } catch {}
  return {
    purpose:
      e.purposeText ||
      (destination ? cleanPurpose(destination, true) : undefined),
    purposeSource: e.purposeText
      ? "visible link/headline text"
      : "cleaned destination title",
    linkText: e.linkText,
    productName: e.productName,
    isLogo: e.isLogo,
    brand: e.logoBrand,
    home,
  };
}
export function composeAlt(
  raw: string,
  ctx: AltContext,
  maxChars: number,
): {
  text: string;
  source?: string;
  decorative?: boolean;
  logo?: boolean;
  textRead?: boolean;
} {
  // English copy conventions ("home", quoted-caption rewriting) must not leak into other languages.
  if (ctx.language && !/^en(?:-|$)/i.test(ctx.language)) {
    const text = (ctx.productName || (ctx.purposeSource === "visible link/headline text" ? ctx.purpose : "") || raw).trim().replace(/\s+/g, " ");
    return { text };
  }
  const caption = cleanCaption(raw);
  if (ctx.isLogo) {
    // Logo text comes from author site metadata, or text actually read by the VLM/OCR.
    const quoted = raw.match(/["“]([^"”]{2,60})["”]/)?.[1];
    const brand = (ctx.brand || quoted || ctx.ocr || "").trim();
    if (
      brand &&
      brand.length <= 60 &&
      !/^(?:logo|brand|image|picture|home)$/i.test(brand)
    )
      return {
        text: cleanCaption(brand + (ctx.home ? " home" : "")),
        logo: true,
        source: ctx.brand ? "caption: author site brand metadata" : undefined,
      };
  }
  const productTitle = ctx.productName?.trim();
  const product =
    productTitle &&
    /(?:\.\.\.|…)\s*$/.test(productTitle) &&
    ctx.purposeSource === "visible link/headline text"
      ? ctx.purpose?.trim()
      : productTitle;
  if (
    product &&
    product.length <= maxChars &&
    !/(?:\.\.\.|…)\s*$/.test(product)
  ) {
    const name = cleanCaption(product);
    const redundant = caption.toLowerCase().includes(name.toLowerCase());
    const combined = name + " — " + caption.replace(/^(?:A|An|The) /, "");
    return {
      text: !redundant && combined.length <= maxChars ? combined : name,
      source:
        !redundant && combined.length <= maxChars
          ? undefined
          : "caption: visible product title",
    };
  }
  const purpose = ctx.purpose && cleanPurpose(ctx.purpose);
  if (purpose && purpose.length <= maxChars) {
    // Same-anchor text already supplies the accessible name. Hide only a proven duplicate.
    const tokens =
      caption
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.filter((t) => t.length > 3) || [];
    const label = ctx.linkText?.toLowerCase() || "";
    if (label && tokens.length >= 2 && tokens.every((t) => label.includes(t)))
      return {
        text: "",
        decorative: true,
        source: "decorative: duplicates visible text in the same link",
      };
    // Choose the destination purpose; never concatenate a URL slug and a photo caption.
    return {
      text: purpose,
      source:
        "functional image link destination: " +
        (ctx.purposeSource || "context"),
    };
  }
  const written = caption.match(/["“]([^"”]{2,100})["”]/)?.[1];
  if (written && /\b(?:words?|letters?|written|reads?|says?)\b/i.test(caption))
    return { text: cleanCaption(written), textRead: true };
  return { text: caption };
}
