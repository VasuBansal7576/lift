import { contrastIssues } from "./contrast.ts";
import type { Page } from "@playwright/test";
import type {
  EvolutionConfig,
  EvolutionPersona,
  TaskContract,
} from "./config.ts";

export interface TaskAttempt {
  converted: boolean;
  blockedBy: [];
  reason: string;
}
const failure = (reason: string): TaskAttempt => ({
  converted: false,
  blockedBy: [],
  reason,
});
async function tabTo(
  page: Page,
  selector: string,
  budget: number,
): Promise<boolean> {
  for (let i = 0; i < budget; i++) {
    await page.keyboard.press("Tab");
    if (
      await page
        .locator(selector)
        .evaluateAll((els) => els.some((el) => el === document.activeElement))
    )
      return true;
  }
  return false;
}
async function named(page: Page, selector: string): Promise<boolean> {
  const snapshot = await page.locator(selector).ariaSnapshot();
  return /(?:button|link|textbox|checkbox|combobox|spinbutton|searchbox)\s+"[^"\n]+"/.test(
    snapshot,
  );
}
export async function runTaskPersona(
  page: Page,
  persona: EvolutionPersona,
  task: TaskContract,
  config: EvolutionConfig,
  rand = () => 0.5,
): Promise<TaskAttempt> {
  const keyboard = persona === "keyboard";
  const sr = persona === "screen-reader";
  if (persona === "low-vision")
    await page.evaluate(() => {
      document.documentElement.style.zoom = "2";
    });
  for (const selector of task.entry) {
    if (keyboard) {
      if (!(await tabTo(page, selector, config.gate.tabBudget)))
        return failure("entry unreachable by Tab");
      await page.keyboard.press("Enter");
    } else {
      if (sr && !(await named(page, selector)))
        return failure("entry has no accessible name/role");
      await page.locator(selector).click({ timeout: 2000 });
    }
  }
  if (persona === "cognitive-load") {
    const burden = await page.evaluate(() => ({
      fields: Array.from(
        document.querySelectorAll("input,select,textarea"),
      ).filter((e) => e.getBoundingClientRect().width > 0).length,
      words: (
        document.querySelector("main")?.textContent ?? document.body.innerText
      )
        .trim()
        .split(/\s+/).length,
    }));
    if (
      burden.fields > config.gate.maxFields ||
      burden.words > config.gate.maxWords
    )
      return failure(
        `task burden: ${burden.fields} fields, ${burden.words} words`,
      );
  }
  if (persona === "low-vision") {
    // axe computes actual composited contrast, font size and text visibility.
    const { AxeBuilder } = await import("@axe-core/playwright");
    const scan = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    if (
      scan.violations.length ||
      (await contrastIssues(page, config.gate.contrastFloor)).length
    )
      return failure("visible task text fails measured contrast");
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth * 1.1,
      )
    )
      return failure("task overflows viewport at 200% zoom");
  }
  for (const field of task.fields) {
    const locator = page.locator(field.selector);
    if (sr && !(await named(page, field.selector)))
      return failure("field has no accessible name/role");
    if (keyboard) {
      if (!(await tabTo(page, field.selector, config.gate.tabBudget)))
        return failure("field unreachable by Tab");
      if (field.check) {
        if (!(await locator.isChecked())) await page.keyboard.press("Space");
      } else {
        await page.keyboard.press("ControlOrMeta+A");
        await page.keyboard.type(field.value);
      }
    } else if (field.check) await locator.check({ timeout: 2000 });
    else await locator.fill(field.value, { timeout: 2000 });
  }
  if (sr && !(await named(page, task.submit)))
    return failure("submit has no accessible name/role");
  if (keyboard) {
    if (!(await tabTo(page, task.submit, config.gate.tabBudget)))
      return failure("submit unreachable by Tab");
    const visibleFocus = await page.locator(task.submit).evaluate((el) => {
      const s = getComputedStyle(el);
      return (
        (s.outlineStyle !== "none" &&
          parseFloat(s.outlineWidth) >= 1 &&
          s.outlineColor !== "rgba(0, 0, 0, 0)") ||
        s.boxShadow !== "none"
      );
    });
    if (!visibleFocus) return failure("submit has no visible focus indicator");
    await page.keyboard.press("Enter");
  } else if (persona === "motor") {
    const box = await page.locator(task.submit).boundingBox();
    if (!box) return failure("submit not visible");
    const x =
      box.x + box.width / 2 + (rand() * 2 - 1) * config.gate.motorJitter;
    const y =
      box.y + box.height / 2 + (rand() * 2 - 1) * config.gate.motorJitter;
    await page.mouse.click(x, y);
  } else await page.locator(task.submit).click({ timeout: 2000 });
  const converted = await page
    .locator(task.success)
    .isVisible()
    .catch(() => false);
  return {
    converted,
    blockedBy: [],
    reason: converted
      ? `${persona} completed served task (SIMULATED)`
      : `${persona} task did not reach success`,
  };
}
export function samplePersona(
  rand: () => number,
  mix: EvolutionConfig["personaMix"],
): EvolutionPersona {
  let v = rand();
  for (const [persona, weight] of Object.entries(mix)) {
    v -= weight;
    if (v < 0) return persona as EvolutionPersona;
  }
  return "cognitive-load";
}
