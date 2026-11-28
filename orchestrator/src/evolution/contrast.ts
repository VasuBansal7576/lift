import type { Page } from "@playwright/test";
import { contrastRatio, parseCssColor } from "../../../traffic/src/contrast.ts";
/** Composite observed solid backgrounds. Unknown paints are reported rather than guessed. */
export async function contrastIssues(
  page: Page,
  floor: number,
): Promise<string[]> {
  const samples = await page.evaluate(() =>
    Array.from(document.querySelectorAll("p,label,button,a,h1,h2,h3,h4,span"))
      .filter(
        (el) =>
          el.getBoundingClientRect().width > 0 &&
          Array.from(el.childNodes).some(
            (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
          ),
      )
      .slice(0, 250)
      .map((el) => {
        const backgrounds: Array<{ color: string; image: string }> = [];
        for (
          let parent: Element | null = el;
          parent;
          parent = parent.parentElement
        ) {
          const s = getComputedStyle(parent);
          backgrounds.push({
            color: s.backgroundColor,
            image: s.backgroundImage,
          });
        }
        return {
          key: el.id
            ? `#${el.id}`
            : `${el.tagName.toLowerCase()}:${Array.from(el.parentElement?.children ?? []).indexOf(el)}`,
          color: getComputedStyle(el).color,
          backgrounds,
        };
      }),
  );
  const issues: string[] = [];
  for (const sample of samples) {
    try {
      let background: [number, number, number] = [255, 255, 255];
      let unknown = false;
      for (const layer of [...sample.backgrounds].reverse()) {
        if (layer.image !== "none") unknown = true;
        if (
          layer.color === "transparent" ||
          /rgba\([^)]*,\s*0\)$/.test(layer.color)
        )
          continue;
        background = parseCssColor(layer.color, background);
      }
      if (unknown) {
        issues.push(`contrast-unmeasured:${sample.key}`);
        continue;
      }
      const foreground = parseCssColor(sample.color, background);
      if (contrastRatio(foreground, background) + 1e-6 < floor)
        issues.push(`contrast:${sample.key}`);
    } catch {
      issues.push(`contrast-unmeasured:${sample.key}`);
    }
  }
  return [...new Set(issues)];
}
