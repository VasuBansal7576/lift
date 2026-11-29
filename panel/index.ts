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
import { runSummary } from "./outcome.ts";
import { remotePageAllowed } from "./privacy.ts";
import { panelConfig, random, jitter } from "./config.ts";
import { accessibility, observe } from "./observe.ts";
import {
  candidates,
  matchCandidate,
  stateKey,
  type Candidate,
} from "./search.ts";
import { plan, validAction, plannerTokenEstimate } from "./planner.ts";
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
      await page.mouse.wheel(
        a.direction === "right" ? 420 : a.direction === "left" ? -420 : 0,
        a.direction === "down" ? 420 : a.direction === "up" ? -420 : 0,
      );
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
        backtracks = 0,
        dropped = 0,
        pending = 0;
      type Frame = {
        key: string;
        path: PanelAction[];
        choices: Candidate[];
        next: number;
      };
      const stack: Frame[] = [],
        visited = new Set<string>();
      result.exploration = {
        status: "budget",
        states: 0,
        unexplored: 1,
        backtracks: 0,
      };
      let currentPath: PanelAction[] = [];
      const unexplored = () =>
        dropped +
        pending +
        stack.reduce((n, f) => n + Math.max(0, f.choices.length - f.next), 0);
      const prepare = async () => {
        if (applyVariant) await input.variant!.apply(page!, persona);
        if (persona === "low-vision")
          await page!.evaluate(
            ({ zoom }) => {
              document.documentElement.style.zoom = String(zoom);
            },
            { zoom: c.zoom },
          );
      };
      const spend = async () => {
        if (
          Date.now() - started >= budget.maxTimeMs ||
          spentSteps >= budget.maxSteps
        )
          return false;
        if (persona === "cognitive") {
          const costs = await distractions(page!);
          const extra =
            costs.motion + costs.modals + costs.countdown + costs.media > 0
              ? c.cognitive.distractionCost
              : 0;
          spentSteps += extra;
          if (spentSteps >= budget.maxSteps) {
            trace.push({ phase: "budget", distractions: costs, spentSteps });
            return false;
          }
        }
        return true;
      };
      const execute = async (
        a: PanelAction,
        observation: Awaited<ReturnType<typeof observe>>["observation"],
        phase: string,
        ranking?: unknown,
      ) => {
        if (!(await spend())) return false;
        if (!validAction(a, persona, observation, history))
          throw new Error("Search candidate violated persona boundary");
        const row: Record<string, unknown> = {
          step: result.steps + 1,
          atMs: Date.now() - started,
          phase,
          observation,
          action: a,
          ranking,
          tokens,
        };
        trace.push(row);
        result.steps++;
        spentSteps++;
        try {
          row.execution = await action(page!, persona, a, rng, c);
        } catch {
          row.actionError = "Action unavailable, ambiguous, or timed out";
        }
        history.push(a);
        await page!.waitForTimeout(200);
        await page!
          .waitForLoadState("domcontentloaded", { timeout: 3000 })
          .catch(() => {});
        // Assessor-only DOM focus audit never enters observations, state identity, or candidate ranking.
        row.auditAfter = await page!
          .evaluate(() => {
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
          })
          .catch(() => null);
        await prepare();
        if (await succeeded(page!, cdp, input.task)) result.completion = true;
        return true;
      };
      const restore = async (frame: Frame) => {
        if (!(await spend()) || !/^https?:/.test(result.entryUrl ?? ""))
          return false;
        result.steps++;
        spentSteps++;
        backtracks++;
        result.exploration = {
          status: "budget",
          states: visited.size,
          unexplored: Math.max(1, unexplored()),
          backtracks,
        };
        trace.push({
          step: result.steps,
          atMs: Date.now() - started,
          phase: "checkpoint",
          entryUrl: result.entryUrl,
          path: frame.path,
        });
        await page!.goto(result.entryUrl!, { waitUntil: "domcontentloaded" });
        await page!.waitForTimeout(200);
        await prepare();
        history.length = 0;
        for (const a of frame.path) {
          const seen = await observe(page!, cdp, persona, c);
          if (!(await execute(a, seen.observation, "checkpoint-replay")))
            return false;
          if (result.completion) return true;
        }
        const seen = await observe(page!, cdp, persona, c);
        currentPath = [...frame.path];
        return stateKey(page!.url(), seen.observation) === frame.key;
      };
      let status: "success" | "unreachable" | "budget" = "budget",
        reason = "Search budget exhausted";
      while (
        !timedOut &&
        spentSteps < budget.maxSteps &&
        Date.now() - started < budget.maxTimeMs
      ) {
        await prepare();
        if (await succeeded(page!, cdp, input.task)) {
          result.completion = true;
          status = "success";
          break;
        }
        const seen = await observe(page!, cdp, persona, c),
          key = stateKey(page!.url(), seen.observation);
        let frame = stack.at(-1);
        if (visited.has(key) && frame?.key !== key) {
          if (!frame || !(await restore(frame))) {
            reason = "Search budget exhausted or checkpoint drifted";
            break;
          }
          if (result.completion) {
            status = "success";
            break;
          }
          continue;
        }
        if (!visited.has(key)) {
          if (visited.size >= (c.maxStates ?? 40)) {
            reason = "State budget exhausted";
            break;
          }
          let choices = candidates(
            persona,
            input.task.description,
            seen.observation,
            history,
          ).filter((x) =>
            validAction(x.action, persona, seen.observation, history),
          );
          visited.add(key);
          pending = choices.length;
          result.exploration = {
            status: "budget",
            states: visited.size,
            unexplored: Math.max(1, unexplored()),
            backtracks,
          };
          let ranking: unknown = {
            source: "heuristic",
            reason: "Deterministic candidate ranking",
          };
          const estimate = plannerTokenEstimate({
            persona,
            task: input.task.description,
            observation: seen.observation,
            history,
            candidates: choices.map(({ action, label }) => ({ action, label })),
          });
          if (
            choices.length &&
            c.provider !== "heuristic" &&
            loadavg()[0] <= 8 &&
            tokens + estimate <= budget.maxTokens
          ) {
            const ranked = await plan({
              persona,
              task: input.task.description,
              ...seen,
              history,
              config: c,
              seed: options.plannerSeed ?? input.seed ?? 12,
              remainingMs: budget.maxTimeMs - (Date.now() - started),
              remoteAllowed:
                c.provider === "gemini"
                  ? await remotePageAllowed(page!.url(), c)
                  : false,
              candidates: choices.map(({ action, label }) => ({
                action,
                label,
              })),
            });
            tokens += ranked.tokens;
            result.remoteVisionUsed ||= ranked.remoteVisionSent === true;
            if (ranked.fallbackReason)
              result.fallbacks = [
                ...new Set([
                  ...(result.fallbacks ?? []),
                  ranked.fallbackReason,
                ]),
              ];
            result.providersUsed = [
              ...new Set([
                ...(result.providersUsed ?? []),
                `${ranked.providerUsed ?? c.provider}/${ranked.modelUsed ?? c.model}`,
              ]),
            ];
            sources.add(ranked.source);
            ranking = {
              source: ranked.source,
              cacheHit: ranked.cacheHit,
              reason: ranked.reason,
              proposed: ranked.action,
              provider: ranked.providerUsed ?? c.provider,
              model: ranked.modelUsed ?? c.model,
              fallback: ranked.fallbackReason,
              remoteVisionSent: ranked.remoteVisionSent === true,
            };
            const prioritized: Candidate[] = [];
            for (const proposed of ranked.rankedActions ?? [ranked.action]) {
              const preferred = matchCandidate(proposed, choices);
              if (preferred >= 0)
                prioritized.push(...choices.splice(preferred, 1));
            }
            choices = [...prioritized, ...choices];
          } else {
            sources.add("heuristic");
            if (c.provider !== "heuristic" && loadavg()[0] > 8)
              ranking = {
                source: "heuristic",
                reason:
                  "Model ranking deferred by machine-load envelope; systematic exploration retained",
              };
            if (persona === "cognitive") {
              tokens += estimate;
              if (tokens > budget.maxTokens) {
                reason = "Cognitive token budget exhausted";
                break;
              }
            }
          }
          const limit = c.maxCandidatesPerState ?? 12;
          dropped += Math.max(0, choices.length - limit);
          choices = choices.slice(0, limit);
          visited.add(key);
          result.exploration = {
            status: "budget",
            states: visited.size,
            unexplored: Math.max(1, unexplored()),
            backtracks,
          };
          frame = { key, path: [...currentPath], choices, next: 0 };
          stack.push(frame);
          pending = 0;
          trace.push({
            phase: "state",
            state: key,
            observedStates: visited.size,
            observation: seen.observation,
            ranking,
            candidates: choices.map((x) => x.action),
            unexplored: unexplored(),
          });
        }
        frame = stack.at(-1)!;
        if (frame.next >= frame.choices.length) {
          stack.pop();
          const parent = stack.at(-1);
          if (!parent) {
            status = dropped ? "budget" : "unreachable";
            reason = dropped
              ? "Candidate budget exhausted"
              : `No reachable route in the explored constrained state graph (${visited.size} states)`;
            break;
          }
          if (!(await restore(parent))) {
            reason = "Search budget exhausted or checkpoint drifted";
            break;
          }
          if (result.completion) {
            status = "success";
            break;
          }
          continue;
        }
        const next = frame.choices[frame.next++];
        if (!(await execute(next.action, seen.observation, "explore"))) {
          reason =
            persona === "cognitive"
              ? "Cognitive step/distraction budget exhausted"
              : "Step budget exhausted";
          break;
        }
        // A no-op is not a checkpoint step. Replaying inert text clicks used to
        // consume most of the budget before returning to a useful viewport.
        const after = await observe(page!, cdp, persona, c);
        currentPath = stateKey(page!.url(), after.observation) === frame.key
          ? [...frame.path]
          : [...frame.path, next.action];
        if (result.completion) {
          status = "success";
          break;
        }
      }
      if (result.completion) status = "success";
      result.exploration = {
        status,
        states: visited.size,
        unexplored:
          status === "success"
            ? unexplored()
            : Math.max(status === "budget" ? 1 : 0, unexplored()),
        backtracks,
      };
      if (!result.completion)
        result.failureReason = `${status === "unreachable" ? "FAIL: no reachable route" : "FAIL: budget exhausted"} (${visited.size} states, ${result.exploration.unexplored} unexplored): ${reason}`;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (options.recordVideo === false) return;
      await page.waitForTimeout(800);
      result.screenshotPath = resolve(dir, "final.png");
      try {
        if (persona === "low-vision") {
          const perceived = await observe(page, cdp, persona, c);
          await writeFile(result.screenshotPath, perceived.png!);
        } else await page.screenshot({ path: result.screenshotPath, timeout: 2000 });
      } catch { result.screenshotPath = null; }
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
    const progress = result.exploration ?? { states: 0, unexplored: 1 };
    result.failureReason = timedOut
      ? `FAIL: budget exhausted (${progress.states} states, ${progress.unexplored} unexplored): time`
      : "Infrastructure error";
    result.exploration = {
      ...(result.exploration ?? { states: 0, unexplored: 1, backtracks: 0 }),
      status: timedOut ? "budget" : "infrastructure",
    };
    result.error = timedOut
      ? undefined
      : e instanceof Error
        ? e.message.replace(/https?:\/\/\S+/g, "[URL]").slice(0, 240)
        : "Unknown browser error";
  } finally {
    if (timer) clearTimeout(timer);
    const ownedPage = page?.context() === context ? page : context.pages()[0];
    if (
      options.recordVideo !== false &&
      !result.screenshotPath &&
      ownedPage &&
      !ownedPage.isClosed()
    ) {
      const path = resolve(dir, "final.png");
      if (
        await ownedPage
          .screenshot({ path, timeout: 1500 })
          .then(() => true)
          .catch(() => false)
      )
        result.screenshotPath = path;
    }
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
    exploration: t.result.exploration,
    ...(t.result.error ? { error: t.result.error } : {}),
  }));
  const representatives: Partial<Record<"success" | "failure", PersonaResult>> =
    {};
  for (const outcome of ["failure", "success"] as const) {
    const chosen = valid.find(
      (t) => t.result.completion === (outcome === "success"),
    );
    if (!chosen) continue;
    if (input.recordVideo === false) continue;
    const recorded = await attempt(
      browser,
      { ...input, seed: chosen.seed },
      c,
      "tremor",
      variant,
      resolve(dir, `representative-${outcome}`),
      applyVariant,
      {
        plannerSeed: input.seed ?? 12,
        maxTimeMs: Math.min(c.maxTimeMs, 30000),
      },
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
    remoteVisionUsed:
      trials.some((t) => t.result.remoteVisionUsed) ||
      Object.values(representatives).some((r) => r?.remoteVisionUsed),
    providersUsed: [
      ...new Set([
        ...trials.flatMap((t) => t.result.providersUsed ?? []),
        ...Object.values(representatives).flatMap(
          (r) => r?.providersUsed ?? [],
        ),
      ]),
    ],
    fallbacks: [...new Set(trials.flatMap((t) => t.result.fallbacks ?? []))],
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
  const dir = resolve(input.outputDir ?? `artifacts/panel-${Date.now()}`);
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
              { recordVideo: input.recordVideo !== false },
            ),
      );
    }
    return { variant, ...runSummary({ results }), results };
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
      dataHandling: {
        remoteVisionUsed: [...before.results, ...(after?.results ?? [])].some(
          (r) => r.remoteVisionUsed,
        ),
        notice: [...before.results, ...(after?.results ?? [])].some(
          (r) => r.remoteVisionUsed,
        )
          ? "page screenshots sent to Google Gemini API"
          : "No page screenshots sent to a remote vision provider",
        providers: [
          ...new Set(
            [...before.results, ...(after?.results ?? [])].flatMap(
              (r) => r.providersUsed ?? [],
            ),
          ),
        ],
      },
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
