import type { ScanSnapshot } from "../fixer/types.ts";
import { contrastRatio, cssColorToRgb } from "../runtime/css-typed.js";
export function regressions(baseline: ScanSnapshot, current: ScanSnapshot) {
  const known = new Set(
    baseline.findings
      .filter((f) => f.source === "axe")
      .map((f) => f.rule + "|" + f.selector),
  );
  const reasons = current.findings
    .filter((f) => f.source === "axe" && !known.has(f.rule + "|" + f.selector))
    .map((f) => `${f.rule}: ${f.selector}`);
  for (const previous of baseline.elements) {
    const next = current.elements.find(
      (e) => e.selector === previous.selector && e.tag === previous.tag,
    );
    if (!next) continue; // axe catches new controls; disappearing content is not itself a proven barrier.
    if (
      previous.named &&
      !next.named &&
      (next.input || ["a", "button"].includes(next.tag))
    )
      reasons.push(`Removed accessible label: ${next.selector}`);
    const ratio = (e: typeof previous) => {
      const fg = cssColorToRgb(e.color),
        bg = cssColorToRgb(e.background || "");
      return fg && bg ? contrastRatio(fg, bg) : null;
    };
    const a = ratio(previous),
      b = ratio(next);
    const minimum =
      next.fontSize >= 24 || (next.fontSize >= 18.66 && next.weight >= 700)
        ? 3
        : 4.5;
    if (next.text && a !== null && b !== null && a >= minimum && b < minimum)
      reasons.push(
        `Contrast drop ${a.toFixed(2)} → ${b.toFixed(2)}: ${next.selector}`,
      );
  }
  return [...new Set(reasons)];
}
