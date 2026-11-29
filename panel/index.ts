import {
  chromium,
  type Browser,
  type Page,
  type CDPSession,
} from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { wilson95, sampleIdentity } from "./stats.ts";
import { resolve } from "node:path";
import { loadavg } from "node:os";
import { panelConfig, random, jitter } from "./config.ts";
import { accessibility, observe } from "./observe.ts";
import { plan, heuristic, validAction } from "./planner.ts";
import {
  PERSONAS,
  type PanelAction,
  type PanelConfig,
  type PanelReport,
  type PanelRun,
  type PanelTask,
  type PersonaId,
  type PersonaResult,
  type RunPanelInput,
} from "./types.ts";
export * from "./types.ts";
export { panelConfig } from "./config.ts";

export async function succeeded(
  page: Page,
  cdp: CDPSession,
  task: PanelTask,
): Promise<boolean> {
  const s = task.success;
  if (s.kind === "url") return page.url().includes(s.includes);
  if (s.kind === "text")
    return page.evaluate(
      (text) => (document.body?.innerText ?? "").includes(text),
      s.includes,
    );
  return (await accessibility(cdp)).some(
    (x) => (!s.role || x.role === s.role) && x.name.includes(s.name),
  );
}
function validate(input: RunPanelInput) {
  if (!!input.url === !!input.pageFactory)
    throw new Error("Provide exactly one url or pageFactory");
  if (input.url && !["http:", "https:"].includes(new URL(input.url).protocol))
    throw new Error("Panel URL must use http(s)");
  if (
    input.task?.allowMutations !== undefined &&
    typeof input.task.allowMutations !== "boolean"
  )
    throw new Error("allowMutations must be an explicit boolean");
  if (!input.task?.description?.trim())
    throw new Error("Natural-language task required");
  const s = input.task.success;
  if (
    !s ||
    !["url", "text", "accessibility"].includes(s.kind) ||
    !(s.kind === "accessibility" ? s.name?.trim() : s.includes?.trim())
  )
    throw new Error(
      "Nonempty URL, text or accessibility success predicate required",
    );
  if (input.seed !== undefined && !Number.isSafeInteger(input.seed))
    throw new Error("Seed must be an integer");
  if (
    input.personas &&
    (!input.personas.length ||
      new Set(input.personas).size !== input.personas.length ||
      input.personas.some((p) => !PERSONAS.includes(p)))
  )
    throw new Error("Invalid or duplicate personas");
  if (
    input.variant &&
    (!input.variant.id?.trim() || typeof input.variant.apply !== "function")
  )
    throw new Error("Variant needs id and apply function");
}
async function action(
  page: Page,
  persona: PersonaId,
  a: PanelAction,
  rng: () => number,
  c: PanelConfig,
) {
  switch (a.type) {
    case "activate": {
      const loc = page
        .getByRole(a.role as Parameters<Page["getByRole"]>[0], {
          name: a.name,
          exact: true,
        })
        .first();
      if (["textbox", "searchbox", "combobox", "spinbutton"].includes(a.role))
        await loc.focus({ timeout: 1800 });
      else await loc.click({ timeout: 1800 });
      break;
    }
    case "click": {
      const offset =
        persona === "tremor" ? jitter(rng, c.jitterRadius) : { dx: 0, dy: 0 };
      const actual = { x: a.x + offset.dx, y: a.y + offset.dy };
      await page.mouse.click(actual.x, actual.y);
      return { requested: { x: a.x, y: a.y }, actual, offset };
    }
    case "key":
      await page.keyboard.press(a.key);
      break;
    case "type":
      await page.keyboard.type(a.text, { delay: 25 });
      break;
    case "scroll":
      await page.mouse.wheel(0, (a.direction === "down" ? 1 : -1) * 420);
      break;
    case "wait":
      await page.waitForTimeout(300);
      break;
    case "stop":
      break;
  }
  return undefined;
}
async function distractions(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element | null) => {
      if (!el) return false;
      const b = el.getBoundingClientRect();
      return (
        b.width > 0 &&
        b.height > 0 &&
        b.right > 0 &&
        b.bottom > 0 &&
        b.left < innerWidth &&
        b.top < innerHeight &&
        getComputedStyle(el).visibility !== "hidden"
      );
    };
    const motion = document
      .getAnimations()
      .filter(
        (a) =>
          a.playState === "running" &&
          visible(
            (a.effect as KeyframeEffect | null)?.target as Element | null,
          ),
      ).length;
    const modals = [
      ...document.querySelectorAll('dialog[open], [aria-modal="true"]'),
    ].filter(visible).length;
    const countdown = [
      ...document.querySelectorAll('[role="timer"],time'),
    ].filter(visible).length;
    const media = [...document.querySelectorAll("video,audio")].filter(
      (e) => visible(e) && !(e as HTMLMediaElement).paused,
    ).length;
    return { motion, modals, countdown, media };
  });
}
async function attempt(
  browser: Browser,
  input: RunPanelInput,
  c: PanelConfig,
  persona: PersonaId,
  variant: string,
  dir: string,
  applyVariant = false,
  options: {
    recordVideo?: boolean;
    plannerSeed?: number;
    maxTimeMs?: number;
  } = {},
): Promise<PersonaResult> {
  await mkdir(dir, { recursive: true });
  const started = Date.now(),
    budget = {
      ...(persona === "cognitive" ? c.cognitive : c),
      ...(options.maxTimeMs ? { maxTimeMs: options.maxTimeMs } : {}),
    };
  const result: PersonaResult = {
    persona,
    variant,
    completion: false,
    steps: 0,
    timeMs: 0,
    failureReason: null,
    tracePath: resolve(dir, "trace.json"),
    videoPath: null,
    screenshotPath: null,
    planner: "heuristic",
  };
  const trace: Record<string, unknown>[] = [];
  const sources = new Set<string>();
  const history: PanelAction[] = [];
  const rng = random((input.seed ?? 12) + PERSONAS.indexOf(persona) * 1009);
  const context = await browser.newContext({
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 1,
    ...(options.recordVideo === false
      ? {}
      : { recordVideo: { dir, size: { width: 1024, height: 768 } } }),
    serviceWorkers: "block",
    reducedMotion: "no-preference",
  });
  let page: Page | undefined;
  let video: ReturnType<Page["video"]> = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  try {
    await context.addInitScript("globalThis.__name = (fn) => fn;");
    context.setDefaultTimeout(2200);
    context.setDefaultNavigationTimeout(Math.min(20000, budget.maxTimeMs));
    if (!input.task.allowMutations) {
      await context.route("**/*", (route) =>
        ["GET", "HEAD", "OPTIONS"].includes(route.request().method())
          ? route.continue()
          : route.abort("blockedbyclient"),
      );
      await context.addInitScript(() => {
        document.addEventListener(
          "submit",
          (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
          },
          true,
        );
        HTMLFormElement.prototype.submit = function () {
          /* read-only panel */
        };
        HTMLFormElement.prototype.requestSubmit = function () {
          /* read-only panel */
        };
        window.open = () => null;
      });
    }
    const work = async () => {
      page = input.pageFactory
        ? await input.pageFactory(context, persona)
        : await context.newPage();
      if (page.context() !== context)
        throw new Error(
          "Factory returned page outside supplied recording context",
        );
      video = page.video();
      if (input.url)
        await page.goto(input.url, { waitUntil: "domcontentloaded" });
      result.entryUrl = page.url();
      await page.waitForTimeout(options.recordVideo === false ? 150 : 600);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Accessibility.enable");
      let tokens = 0,
        spentSteps = 0,
        unchanged = 0;
      let previousObservation = "",
        stalled = false;
      let perceptionHistory: PanelAction[] = [];
      for (let i = 0; i < budget.maxSteps && !timedOut; i++) {
        if (Date.now() - started >= budget.maxTimeMs) {
          result.failureReason = "Time budget exhausted";
          break;
        }
        if (applyVariant) await input.variant!.apply(page, persona);
        if (persona === "low-vision")
          await page.evaluate(
            ({ zoom, blur }) => {
              document.documentElement.style.zoom = String(zoom);
              document.documentElement.style.filter = `blur(${blur}px)`;
            },
            { zoom: c.zoom, blur: c.blurPx },
          );
        if (await succeeded(page, cdp, input.task)) {
          result.completion = true;
          break;
        }
        const seen = await observe(page, cdp, persona, c);
        const fingerprint = JSON.stringify(seen.observation);
        if (fingerprint !== previousObservation) perceptionHistory = [];
        unchanged = fingerprint === previousObservation ? unchanged + 1 : 0;
        previousObservation = fingerprint;
        if (unchanged >= 3) stalled = true;
        const estimatedTokens =
          Math.ceil(
            (JSON.stringify(seen.observation).length +
              input.task.description.length +
              JSON.stringify(history.slice(-8)).length +
              1000) /
              4,
          ) + 180;
        if (tokens + estimatedTokens > budget.maxTokens) {
          result.failureReason = "Token budget exhausted";
          break;
        }
        let costs: Awaited<ReturnType<typeof distractions>> | undefined;
        if (persona === "cognitive") {
          costs = await distractions(page);
          spentSteps +=
            costs.motion + costs.modals + costs.countdown + costs.media > 0
              ? c.cognitive.distractionCost
              : 0;
          if (spentSteps >= budget.maxSteps) {
            result.failureReason =
              "Cognitive budget exhausted by distracting motion, modal, media or countdown";
            trace.push({
              step: i,
              observation: seen.observation,
              distractions: costs,
              spentSteps,
            });
            break;
          }
        }
        const next = stalled
          ? {
              action: heuristic(
                persona,
                input.task.description,
                seen.observation,
                perceptionHistory,
              ),
              source: "heuristic" as const,
              tokens: estimatedTokens,
              cacheHit: false,
              reason:
                "Planner stalled on unchanged perception for three attempts; deterministic heuristic fallback",
            }
          : await plan({
              persona,
              task: input.task.description,
              ...seen,
              history,
              fallbackHistory: perceptionHistory,
              config: c,
              seed: options.plannerSeed ?? input.seed ?? 12,
              remainingMs: budget.maxTimeMs - (Date.now() - started),
            });
        tokens += next.tokens;
        sources.add(next.source);
        const row: Record<string, unknown> = {
          step: i + 1,
          atMs: Date.now() - started,
          observation: seen.observation,
          action: next.action,
          planner: next.source,
          cacheHit: next.cacheHit,
          plannerReason: next.reason,
          tokens,
          distractions: costs,
        };
        trace.push(row);
        if (!validAction(next.action, persona, seen.observation, history)) {
          result.failureReason = "Planner action violates persona boundary";
          row.actionError = result.failureReason;
          break;
        }
        if (next.action.type === "stop") {
          result.failureReason = next.action.reason;
          break;
        }
        result.steps++;
        spentSteps++;
        try {
          row.execution = await action(page, persona, next.action, rng, c);
          // Assessor audit only: never supplied to the planner or next observation.
          row.auditAfter = await page.evaluate(() => {
            const el = document.activeElement;
            return {
              url: location.href,
              activeElement: el
                ? {
                    tag: el.tagName,
                    id: el.id,
                    role: el.getAttribute("role"),
                    ariaLabel: el.getAttribute("aria-label"),
                    text: (el.textContent ?? "").trim().slice(0, 160),
                    tabIndex: (el as HTMLElement).tabIndex,
                  }
                : null,
            };
          });
        } catch {
          row.actionError = "Action unavailable, ambiguous, or timed out";
        }
        history.push(next.action);
        perceptionHistory.push(next.action);
        await page.waitForTimeout(250);
        if (await succeeded(page, cdp, input.task)) {
          result.completion = true;
          break;
        }
        if (spentSteps >= budget.maxSteps) {
          result.failureReason = "Step budget exhausted";
          break;
        }
      }
      if (options.recordVideo === false) return;
      await page.waitForTimeout(800);
      result.screenshotPath = resolve(dir, "final.png");
      await page
        .screenshot({ path: result.screenshotPath, timeout: 2000 })
        .catch(() => {
          result.screenshotPath = null;
        });
    };
    const timeout = new Promise<void>((_, reject) => {
      timer = setTimeout(
        () => {
          timedOut = true;
          reject(new Error("Attempt time budget exhausted"));
        },
        Math.max(1, budget.maxTimeMs - (Date.now() - started)),
      );
    });
    await Promise.race([work(), timeout]);
  } catch (e) {
    result.failureReason = timedOut
      ? "Time budget exhausted"
      : "Infrastructure error";
    result.error = timedOut
      ? undefined
      : e instanceof Error
        ? e.message.replace(/https?:\/\/\S+/g, "[URL]").slice(0, 240)
        : "Unknown browser error";
  } finally {
    if (timer) clearTimeout(timer);
    video ??= context.pages()[0]?.video() ?? null;
    await context.close().catch(() => {});
    if (video)
      result.videoPath = await (video as NonNullable<ReturnType<Page["video"]>>)
        .path()
        .catch(() => null);
    result.timeMs = Date.now() - started;
    result.planner =
      sources.size > 1 ? "mixed" : sources.has("llm") ? "llm" : "heuristic";
    if (!result.completion && !result.failureReason)
      result.failureReason = "Step budget exhausted";
    if (result.completion) result.failureReason = null;
    await writeFile(
      result.tracePath,
      JSON.stringify(
        {
          schemaVersion: 1,
          label: "SIMULATED",
          persona,
          variant,
          seed: input.seed ?? 12,
          plannerSeed: options.plannerSeed ?? input.seed ?? 12,
          recorded: options.recordVideo !== false,
          task: input.task,
          config: c,
          result,
          trace,
        },
        null,
        2,
      ),
    );
  }
  return result;
}
async function stochasticAttempt(
  browser: Browser,
  input: RunPanelInput,
  c: PanelConfig,
  variant: string,
  dir: string,
  applyVariant: boolean,
): Promise<PersonaResult> {
  const started = Date.now(),
    scheduled = c.stochasticRollouts ?? 20,
    budget = c.stochasticTimeBudgetMs ?? 180000;
  const trials: { seed: number; result: PersonaResult }[] = [];
  for (let i = 0; i < scheduled; i++) {
    const remaining = budget - (Date.now() - started);
    if (remaining <= 1000) break;
    if (loadavg()[0] > 8)
      throw new Error(
        "Panel deferred between stochastic rollouts: machine load exceeds8",
      );
    const seed = (input.seed ?? 12) + i;
    const result = await attempt(
      browser,
      { ...input, seed },
      c,
      "tremor",
      variant,
      resolve(dir, "rollouts", String(seed)),
      applyVariant,
      {
        recordVideo: false,
        plannerSeed: input.seed ?? 12,
        maxTimeMs: Math.min(c.maxTimeMs, 30000, remaining),
      },
    );
    trials.push({ seed, result });
  }
  const valid = trials.filter((t) => !t.result.error),
    completed = valid.filter((t) => t.result.completion).length;
  const scope =
    input.sampleScope ??
    `${input.url ?? trials[0]?.result.entryUrl ?? "unknown-factory"}::${variant}`;
  const samples = trials.map((t) => ({
    seed: t.seed,
    sampleId: sampleIdentity(scope, input.task, c, t.seed),
    completion: t.result.completion,
    steps: t.result.steps,
    timeMs: t.result.timeMs,
    failureReason: t.result.failureReason,
    tracePath: t.result.tracePath,
    ...(t.result.error ? { error: t.result.error } : {}),
  }));
  const representatives: Partial<Record<"success" | "failure", PersonaResult>> =
    {};
  for (const outcome of ["failure", "success"] as const) {
    const chosen = valid.find(
      (t) => t.result.completion === (outcome === "success"),
    );
    if (!chosen) continue;
    const recorded = await attempt(
      browser,
      { ...input, seed: chosen.seed },
      c,
      "tremor",
      variant,
      resolve(dir, `representative-${outcome}`),
      applyVariant,
      { plannerSeed: input.seed ?? 12 },
    );
    if (recorded.completion !== chosen.result.completion)
      recorded.error =
        "Representative replay outcome differs from sampled attempt; live page or planner drift";
    representatives[outcome] = recorded;
  }
  const first = valid[0]?.result ?? trials[0]?.result;
  if (!first)
    throw new Error("No stochastic rollout could start within budget");
  const representative = first.completion
    ? representatives.success
    : representatives.failure;
  return {
    ...(representative ?? first),
    timeMs: Date.now() - started,
    rates: {
      completed,
      total: valid.length,
      scheduled,
      excluded: trials.length - valid.length,
      complete: valid.length === scheduled,
      completionRate: valid.length ? completed / valid.length : null,
      ci95: wilson95(completed, valid.length),
      method: "wilson-95",
      scope,
      seeds: valid.map((t) => t.seed),
      samples,
      ...(representatives.success
        ? { representativeSuccess: representatives.success }
        : {}),
      ...(representatives.failure
        ? { representativeFailure: representatives.failure }
        : {}),
    },
  };
}
export async function runPanel(input: RunPanelInput): Promise<PanelReport> {
  validate(input);
  const c = panelConfig(input.config);
  if (loadavg()[0] > 8)
    throw new Error(
      "Panel deferred: machine one-minute load exceeds 8; retry when load falls",
    );
  const dir = resolve(input.outputDir ?? `data/panel-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  const startedAt = new Date().toISOString();
  const browser = await chromium.launch({ headless: true });
  const run = async (variant: string, key: string): Promise<PanelRun> => {
    const results: PersonaResult[] = [];
    for (const persona of input.personas ?? PERSONAS) {
      if (loadavg()[0] > 8)
        throw new Error(
          "Panel paused before next recording: machine load exceeds 8",
        );
      results.push(
        persona === "tremor"
          ? await stochasticAttempt(
              browser,
              input,
              c,
              variant,
              resolve(dir, key, persona),
              key === "after",
            )
          : await attempt(
              browser,
              input,
              c,
              persona,
              variant,
              resolve(dir, key, persona),
              key === "after",
            ),
      );
    }
    const completed = results.filter((x) => x.completion).length,
      failed = results.length - completed;
    return {
      variant,
      headline: `${results.length} of your customers tried to buy; ${failed} could not`,
      completed,
      failed,
      results,
    };
  };
  try {
    const before = await run("before", "before");
    const after = input.variant
      ? await run(input.variant.id, "after")
      : undefined;
    const report: PanelReport = {
      schemaVersion: 1,
      label: "SIMULATED",
      seed: input.seed ?? 12,
      task: input.task,
      startedAt,
      config: c,
      before,
      ...(after ? { after } : {}),
      jsonPath: resolve(dir, "panel.json"),
    };
    await writeFile(report.jsonPath, JSON.stringify(report, null, 2));
    return report;
  } finally {
    await browser.close();
  }
}
