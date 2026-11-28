import type { PatchEvidence, ScanSnapshot, SiteResult } from "./types.ts";
export function altQuality(
  before: ScanSnapshot,
  after: ScanSnapshot,
  evidence: PatchEvidence[],
): NonNullable<SiteResult["altQuality"]> {
  const bySource: NonNullable<SiteResult["altQuality"]>["bySource"] =
    Object.fromEntries(
      [
        "model",
        "model (local)",
        "caption",
        "context",
        "filename",
        "decorative",
        "functional",
      ].map((source) => [source, { count: 0, samples: [] }]),
    );
  for (const e of evidence.filter((e) => e.attribute === "alt")) {
    const source = e.source.startsWith("model (local)")
      ? "model (local)"
      : e.source.startsWith("OCR:")
        ? "ocr"
        : e.source.startsWith("decorative:")
          ? "decorative"
          : e.source.includes("actual rendered image")
            ? "model"
            : /figcaption|image title|^caption:/.test(e.source)
              ? "caption"
              : e.source.includes("filename")
                ? "filename"
                : e.source.includes("destination")
                  ? "functional"
                  : "context";
    const group = bySource[source] || { count: 0, samples: [] };
    group.count++;
    if (group.samples.length < 4)
      group.samples.push({
        alt: e.value,
        selector: e.selector,
        review: e.review,
      });
    bySource[source] = group;
  }
  const unresolved = before.elements.filter(
    (e) =>
      e.image &&
      e.alt === null &&
      !evidence.some((p) => p.attribute === "alt" && p.selector === e.selector),
  ).length;
  const needsDescription = Math.max(
    unresolved,
    after.findings.filter((f) => f.rule === "image-alt").length,
  );
  const unverifiedDescriptions =
    (bySource.filename?.count || 0) + (bySource.context?.count || 0);
  return {
    scope:
      "Generated alts for images originally missing alt; source quality is separate from axe. Model/caption accuracy still needs human review.",
    bySource,
    needsDescription,
    unverifiedDescriptions,
    semanticUnfixed: needsDescription + unverifiedDescriptions,
  };
}
