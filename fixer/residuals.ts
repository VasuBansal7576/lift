import type { Page } from "@playwright/test";
import type { ScanSnapshot, PatchEvidence } from "./types.ts";
export async function residualReasons(
  page: Page,
  after: ScanSnapshot,
  rejected: string[],
  pending: string[],
  evidence: PatchEvidence[],
) {
  const entries = await page.evaluate(
    ({ findings, elements, rejected, pending, evidence }) => {
      const mapped = new Map<Element, (typeof elements)[number]>();
      for (const e of elements)
        try {
          const node = document.querySelector(e.selector);
          if (node) mapped.set(node, e);
        } catch {}
      return findings
        .filter((f) => f.source === "axe")
        .map((f) => {
          let el: Element | null = null;
          try {
            el = document.querySelector(f.selector);
          } catch {}
          const data = el ? mapped.get(el) : undefined;
          let reason =
            "Rule requires a human/source repair outside the allowlisted operations";
          if (
            /^(image-alt|label|select-name|link-name|button-name|html-has-lang|color-contrast)$/.test(
              f.rule,
            )
          ) {
            if (!el)
              reason =
                "Cross-frame/shadow target or selector unavailable to the bounded main-document writer";
            else if (!data && el !== document.documentElement)
              reason =
                "Target outside discovery budget, hidden state, or not represented by the main-document writer";
            else if (
              data &&
              rejected.some(
                (r) =>
                  r.includes(JSON.stringify(data.selector)) ||
                  (data.css && r.includes(JSON.stringify(data.css))),
              )
            )
              reason =
                "Existing runtime sanitizer or geometry/name/contrast guard rejected this target repair";
            else if (f.rule === "image-alt" && data && !data.imageLoaded)
              reason = "Image did not load; no actual pixels to describe";
            else if (f.rule === "color-contrast" && data && !data.background)
              reason =
                "Transparent/image background cannot be safely resolved without changing design";
            else if (
              data &&
              pending.some((p) =>
                p.startsWith(data.selector + ": needs description"),
              )
            )
              reason =
                "UNFIXED: generic/unknown filename and insufficient descriptive context; pixels require a description";
            else if (pending.some((p) => p.includes("patch budget")))
              reason =
                "Existing runtime/configured operation budget reached (prioritises common error types)";
            else if (data && evidence.some((e) => e.selector === data.selector))
              reason =
                "Prepared repair did not resolve this rule; requires human semantic review";
            else if (pending.some((p) => p.includes("503")))
              reason =
                "Model service unavailable and no sufficiently descriptive pixel/context evidence; image remains UNFIXED";
            else if (pending.some((p) => p.includes("429")))
              reason =
                "Free model quota exhausted and context/filename evidence was insufficient";
            else
              reason =
                "No sufficiently meaningful context, loaded image description, or safe validated operation";
          }
          return { rule: f.rule, reason };
        });
    },
    {
      findings: after.findings,
      elements: after.elements,
      rejected,
      pending,
      evidence,
    },
  );
  const grouped = new Map<
    string,
    { rule: string; reason: string; count: number }
  >();
  for (const r of entries) {
    const key = r.rule + "|" + r.reason;
    const value = grouped.get(key) || { ...r, count: 0 };
    value.count++;
    grouped.set(key, value);
  }
  return [...grouped.values()];
}
