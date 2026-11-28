import type { Page } from "@playwright/test";
export interface AgentStep {
  by: "role" | "label";
  role?: string;
  name: string;
  action: "visible" | "click" | "fill" | "check" | "text";
  value?: string;
}
export interface AgentTask {
  name: string;
  url: string;
  localDemo?: boolean;
  specFile?: string;
  steps: AgentStep[];
}
export interface AgentOutcome {
  screenshot?: string;
  success: boolean;
  stepsCompleted: number;
  evidence: string[];
}
export interface AgentReadyScore {
  before: number;
  after: number;
  total: number;
  tasks: {
    name: string;
    url: string;
    repair: string;
    before: AgentOutcome;
    after: AgentOutcome;
  }[];
  scope: string;
  measuredAt: string;
}
export function isLoopback(raw: string) {
  const u = new URL(raw);
  return (
    ["http:", "https:"].includes(u.protocol) &&
    ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)
  );
}
export function validateTasks(raw: unknown): AgentTask[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 50)
    throw new Error("Expected 1..50 agent tasks");
  for (const t of raw) {
    if (
      !t ||
      typeof t.name !== "string" ||
      typeof t.url !== "string" ||
      !/^https?:/.test(t.url) ||
      new URL(t.url).username ||
      new URL(t.url).password ||
      !Array.isArray(t.steps) ||
      !t.steps.length ||
      t.steps.length > 30
    )
      throw new Error("Invalid agent task");
    if (t.localDemo && !isLoopback(t.url))
      throw new Error("Write actions require an explicit loopback demo");
    for (const s of t.steps) {
      if (
        !["role", "label"].includes(s.by) ||
        typeof s.name !== "string" ||
        (!s.name && s.action !== "text") ||
        (s.by === "role" && typeof s.role !== "string") ||
        !["visible", "click", "fill", "check", "text"].includes(s.action) ||
        (["fill", "text"].includes(s.action) &&
          (typeof s.value !== "string" || !s.value))
      )
        throw new Error("Invalid accessibility-tree step");
      if (
        !t.localDemo &&
        !["visible", "text"].includes(s.action) &&
        !(s.action === "click" && s.by === "role" && s.role === "link")
      )
        throw new Error(
          "Public tasks may only open links or observe named elements",
        );
    }
  }
  return raw;
}
/** Actions use ONLY accessible roles/names or labels. No DOM, CSS, XPath, coordinates or text locators. */
export async function runTask(
  page: Page,
  task: AgentTask,
  afterNavigation?: () => Promise<void>,
  onStep?: (text: string) => Promise<void>,
): Promise<AgentOutcome> {
  validateTasks([task]);
  const evidence: string[] = [];
  let completed = 0;
  try {
    for (const s of task.steps) {
      // Recheck actual destination at every step, including redirects and navigation within a local task.
      if (task.localDemo && !isLoopback(page.url()))
        throw new Error("Local task left loopback; action blocked");
      const locator =
        s.by === "label"
          ? page.getByLabel(s.name, { exact: true })
          : page.getByRole(s.role as any, { name: s.name, exact: true });
      await locator.waitFor({ state: "visible", timeout: 2200 });
      if (s.action === "click") {
        // Public navigation must remain an HTTP(S) link. No javascript:, mailto:, downloads or submit buttons.
        if (!task.localDemo) {
          const href = await locator.getAttribute("href");
          if (
            !href ||
            !/^https?:/.test(new URL(href, page.url()).href) ||
            (await locator.getAttribute("download")) !== null
          )
            throw new Error("Unsafe public link blocked");
        }
        await locator.click({ timeout: 2200 });
        await page.waitForLoadState("domcontentloaded");
        if (afterNavigation) await afterNavigation();
      } else if (s.action === "fill")
        await locator.fill(s.value!, { timeout: 2200 });
      else if (s.action === "check") await locator.check({ timeout: 2200 });
      else if (
        s.action === "text" &&
        !(await locator.ariaSnapshot()).includes(s.value || "\u0000")
      )
        throw new Error("Expected task outcome absent");
      completed++;
      const line = `${completed}. ${s.action} ${s.by === "role" ? s.role : "label"}: ${s.name}`;
      evidence.push(line);
      if (onStep) await onStep(line);
    }
    return { success: true, stepsCompleted: completed, evidence };
  } catch {
    const step = task.steps[completed];
    const line = `Stopped at ${completed + 1}: ${step?.action} ${step?.role || "label"} "${step?.name}" unavailable or unsafe; no fallback selectors used.`;
    evidence.push(line);
    if (onStep) await onStep(line);
    return { success: false, stepsCompleted: completed, evidence };
  }
}
export function scoreTasks(tasks: AgentReadyScore["tasks"]): AgentReadyScore {
  return {
    measuredAt: new Date().toISOString(),
    before: tasks.filter((t) => t.before.success).length,
    after: tasks.filter((t) => t.after.success).length,
    total: tasks.length,
    tasks,
    scope:
      "Measured named tasks using Playwright accessibility roles/labels only. Public navigation is read-only; loopback checkout uses synthetic data. No claim about all agents, all journeys or compliance.",
  };
}
