import { measurePanelFitness, panelParents, PanelFitnessUnavailableError, completePanelFitness } from "../../../panel/fitness.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { serveSites } from "../../../agent/src/serve.ts";
import type { PatchSpec } from "../../../shared/patch-spec.ts";
import { parseArgv } from "../config.ts";
import {
  runFlagAgent,
  pauseExperiment,
  loadFlagSetupFromExperiment,
  startExperiment,
} from "../agents/flag.ts";
import { runTrafficAgent } from "../agents/traffic.ts";
import { pauseForHumanApproval } from "../agents/approval.ts";
import {
  waitForResults,
  fetchExperimentResults,
} from "../flagsmith/results.ts";
import { FlagsmithHttp } from "../flagsmith/http.ts";
import { EventLog } from "../log.ts";
import { assertAllowedUrl } from "../loopback.ts";
import { dataDir, statePath } from "../paths.ts";
import { writePassedSpecs } from "../specs.ts";
import { measureEvolutionTimeSaved } from "../time-saved.ts";
import { startUiServer } from "../ui-server.ts";
import type { FlagSetup, GenerationRecord, OrchEvent } from "../types.ts";
import type { EvolutionConfig, EvolutionTarget } from "./config.ts";
import { gatePopulation } from "./gate.ts";
import {
  generatePopulation,
  gateCanary,
  type MutatorCounters,
} from "./mutator.ts";
import { installRuntime, observeSurface, openTask } from "./surface.ts";
import { selectGeneration } from "./selection.ts";

export async function runEvolution(
  c: EvolutionConfig,
  target: EvolutionTarget,
  options: {
    screenshots?: string;
    noUi?: boolean;
    resumeState?: string;
    onExperiment?: (
      flag: FlagSetup,
      generation: GenerationRecord,
      stage: "running" | "results",
    ) => Promise<void>;
  } = {},
) {
  const resume = options.resumeState
    ? (JSON.parse(readFileSync(options.resumeState, "utf8")) as {
        startedAt: string;
        siteUrl: string;
        flagName: string;
        generations: GenerationRecord[];
        events?: OrchEvent[];
        evolution: { config: EvolutionConfig; counters: MutatorCounters };
      })
    : null;
  if (resume && !resume.evolution.config.rngMode)
    c = { ...c, rngMode: "run-id-v0" };
  if (resume) {
    if (resume.siteUrl !== target.url)
      throw new Error("Resume target mismatch");
    if (JSON.stringify(resume.evolution.config.panelFitness ?? { enabled: false, task: null }) !== JSON.stringify(c.panelFitness)) throw new Error("Resume cannot change pre-registered panelFitness");
    for (const key of [
      "population",
      "generations",
      "minGenerations",
      "patience",
      "minLift",
      "mutationRate",
      "crossoverRate",
      "seed",
      "trafficN",
      "keepRate",
      "threshold",
      "minIdentitiesPerArm",
      "minConversionsPerArm",
      "personaMix",
      "gate",
    ] as const) {
      if (
        JSON.stringify(resume.evolution.config[key]) !== JSON.stringify(c[key])
      )
        throw new Error(`Resume cannot change pre-registered ${key}`);
    }
  }
  const started = resume ? Date.parse(resume.startedAt) : Date.now();
  const log = new EventLog(true, resume?.events ?? []);
  const opts = {
    ...parseArgv([]),
    siteUrl: target.url,
    apply: c.apply,
    allowRemote: c.allowRemote,
    trafficN: c.trafficN,
    threshold: c.threshold,
    resultsWaitMs: c.resultsWaitMs,
    evolution: c,
    task: target.task,
    requestCounter: { count: 0 },
  };
  for (const [label, url] of Object.entries({
    site: opts.siteUrl,
    api: opts.apiUrl,
    admin: opts.adminApiUrl,
    events: opts.eventsUrl,
  }))
    if (label === "site" || c.apply)
      assertAllowedUrl(url, c.allowRemote, label);
  const base = resume?.flagName ?? `lift_orch_evo_${Date.now().toString(36)}`;
  opts.flagName = base;
  process.env.LIFT_ORCH_FLAG = base;
  process.env.LIFT_ORCH_CONTROL_SPEC = "";
  process.env.LIFT_TRAFFIC_SEED = String(c.seed);
  const isLocal = ["127.0.0.1", "localhost", "[::1]"].includes(
    new URL(target.url).hostname,
  );
  const site = isLocal
    ? await serveSites(Number(new URL(target.url).port), { allowMock: true })
    : undefined;
  if (site?.reused && c.apply)
    throw new Error(
      "Evolution requires an owned site server to switch gated spec/flag generations safely",
    );
  log.emit(
    "conductor",
    "start",
    `Evolution: ${c.population} candidates × up to ${c.generations} generations; SIMULATED traffic`,
  );
  const browser = await chromium.launch({ headless: true });
  const ui = options.noUi
    ? undefined
    : await startUiServer(log, c.uiPort, {
        screenshotRoot: options.screenshots,
      });
  const http = new FlagsmithHttp({
    baseUrl: opts.adminApiUrl,
    token: opts.adminToken,
  });
  const requestsStart = FlagsmithHttp.requestCount;
  const counters: MutatorCounters = resume?.evolution.counters ?? {
    llmCalls: 0,
    cacheHits: 0,
  };
  const generations: GenerationRecord[] = resume?.generations ?? [];
  let champion: PatchSpec | null = null;
  let parents: PatchSpec[] = [];
  let active: FlagSetup | undefined;
  let plateau = 0;
  let stopReason = "generation-budget";
  let lastImprovement: number | null = null;
  let bestObservedLift: number | null = null;
  const checkpointState = (phase: string) => {
    mkdirSync(dataDir(), { recursive: true });
    writeFileSync(
      statePath(),
      JSON.stringify(
        {
          phase,
          siteUrl: opts.siteUrl,
          flagName: base,
          metricEvent: opts.metricEvent,
          threshold: c.threshold,
          generations,
          events: log.events,
          flag: generations.at(-1)?.flag,
          startedAt: new Date(started).toISOString(),
          evolution: { config: c, counters, simulated: true },
        },
        null,
        2,
      ),
    );
  };
  try {
    if (resume) {
      let resumedResults:
        Awaited<ReturnType<typeof fetchExperimentResults>> | undefined;
      const last = generations.at(-1);
      if (!last?.flag || !c.apply)
        throw new Error("Resume needs a real prior experiment");
      const verified = await loadFlagSetupFromExperiment(
        opts,
        last.flag.experimentId,
        http,
      );
      if (verified.flagName !== last.flag.flagName)
        throw new Error("Resume experiment/flag mismatch");
      if (!last.recommendation) {
        const checkpoint = resolve(
          dataDir(),
          `traffic-${last.flag.experimentId}.jsonl`,
        );
        if (!existsSync(checkpoint))
          throw new Error(
            "Interrupted traffic needs its durable per-identity checkpoint",
          );
        const { data: experiment } = await http.get<
          import("../agents/flag.ts").ExperimentRecord
        >(
          `/environments/${opts.environmentKey}/experiments/${last.flag.experimentId}/`,
        );
        await startExperiment(http, opts.environmentKey, experiment);
        active = last.flag;
        process.env.LIFT_RUN_ID = `${base}_g${last.generation}`;
        process.env.LIFT_ORCH_FLAG = last.flag.flagName;
        process.env.LIFT_ORCH_CONTROL_SPEC = last.controlSpec ? "1" : "";
        writePassedSpecs(last.passed, last.controlSpec);
        site?.setAllowMock(false);
        log.snapshot = {
          generations,
          flag: last.flag,
          prompt: c.prompt,
          simulated: true,
        };
        log.setPhase("traffic");
        last.visits = await runTrafficAgent(
          { ...opts, evolutionGeneration: last.generation },
          last.flag,
          last.passed,
          last.controlSpec,
          log,
        );
        resumedResults = await waitForResults(
          opts,
          last.flag.experimentId,
          c.resultsWaitMs,
          undefined,
          Math.ceil(c.trafficN * 0.98),
        );
        await pauseExperiment(
          http,
          opts.environmentKey,
          last.flag.experimentId,
          log,
        );
        active = undefined;
      }
      const results =
        resumedResults === undefined
          ? await fetchExperimentResults(
              opts,
              last.flag.experimentId,
              false,
              http,
            )
          : resumedResults;
      const selected = selectGeneration(
        results,
        c,
        last.passed.map((p) => p.spec),
        last.controlSpec,
      );
      if (selected.parents.length < 2)
        throw new Error(
          "Resume still lacks a complete pre-registered result; no extra traffic is sent",
        );
      plateau = 0;
      parents = selected.parents;
      champion = selected.champion;
      last.recommendation = selected.recommendation;
      lastImprovement = selected.improvement;
      bestObservedLift =
        selected.arms.find((a) => a.key !== "control")?.lift ?? null;
      Object.assign(last, {
        selection: {
          parents: parents.map((p) => p.id),
          killed: selected.killed,
          unselected: selected.unselected,
          arms: selected.arms,
          improvement: selected.improvement,
        },
      });
      for (const record of [...generations].reverse()) {
        if (record.selection?.improvement != null) break;
        plateau++;
      }
      if (last.generation >= c.minGenerations && plateau >= c.patience)
        stopReason = "plateau-no-demonstrated-improvement";
      log.emit(
        "conductor",
        "info",
        `Resuming after gen-${last.generation} from actual Flagsmith results; no visits replayed`,
        { parents: parents.map((p) => p.id), champion: champion?.id },
      );
    }
    for (
      let generation = (generations.at(-1)?.generation ?? 0) + 1;
      generation <= c.generations;
      generation++
    ) {
      process.env.LIFT_RUN_ID = `${base}_g${generation}`;
      if (active)
        await pauseExperiment(
          http,
          opts.environmentKey,
          active.experimentId,
          log,
        );
      active = undefined;
      site?.setAllowMock(true);
      const context = await browser.newContext();
      const page = await context.newPage();
      await installRuntime(page);
      log.setPhase("scanning");
      const url = new URL(target.url);
      url.searchParams.set("lift_variant", "control");
      await page.goto(url.href, { waitUntil: "networkidle" });
      const before = await observeSurface(page, target.task);
      await openTask(page, target.task);
      const after = await observeSurface(page, target.task);
      log.emit("scanner", "done", `Generation ${generation}: observed ${before.length} initial and ${after.length} task-open surface nodes`);
      await context.close();
      log.setPhase("mutating");
      const candidates = await generatePopulation({
        config: c,
        nodes: [...before, ...after],
        generation,
        parents,
        counters,
        log,
      });
      const canary = gateCanary(before, generation);
      if (canary) candidates.push(canary);
      const screenshots = options.screenshots
        ? resolve(options.screenshots, `g${generation}`)
        : undefined;
      if (screenshots) mkdirSync(screenshots, { recursive: true });
      log.setPhase("gating");
      const gated = await gatePopulation(
        browser,
        target,
        c,
        candidates,
        champion,
        log,
        screenshots,
      );
      const passed = gated.filter((r) => r.passed);
      const rejected = gated.filter((r) => !r.passed);
      const record: GenerationRecord = {
        generation,
        scan: { url: target.url, axe: gated[0].baseline },
        candidates,
        gated,
        passed,
        rejected,
        controlSpec: champion,
      };
      generations.push(record);
      log.snapshot = { generations, prompt: c.prompt, simulated: true };
      log.writeLive();
      if (!passed.length) {
        stopReason = "all-variants-killed";
        log.setPhase("aborted");
        break;
      }
      if (c.panelFitness.enabled && c.panelFitness.task) {
        record.panelFitness = [];
        for (const candidate of passed) {
          log.emit("conductor", "info", `SIMULATED Persona Panel fitness: ${candidate.spec.id}; no conversion events emitted`);
          try {
            record.panelFitness.push(await measurePanelFitness({
              url: target.url, task: c.panelFitness.task, spec: candidate.spec,
              seed: c.seed, outputDir: resolve(dataDir(), "panel", `g${generation}`, candidate.spec.id),
              config: c.panelFitness.config,
            }));
          } catch (error) {
            if (!(error instanceof PanelFitnessUnavailableError)) throw error;
            log.emit("conductor", "info", `SIMULATED panel not yet measurable: ${candidate.spec.id}; statistical selection retained`);
          }
        }
      }
      writePassedSpecs(passed, champion);
      process.env.LIFT_ORCH_CONTROL_SPEC = champion ? "1" : "";
      process.env.LIFT_ORCH_FLAG =
        generation === 1 ? base : `${base}_g${generation}`;
      log.setPhase("flagging");
      const flag = await runFlagAgent(
        opts,
        passed,
        generation,
        "control",
        log,
        {
          http,
          runCli: async () => ({
            code: 127,
            stdout: "",
            stderr: "Evolution uses counted Admin API",
          }),
          championId: champion?.id,
        },
      );
      record.flag = flag;
      if (!c.apply) {
        stopReason = "dry-run-no-statistical-selection";
        break;
      }
      active = flag;
      site?.setAllowMock(false);
      if (options.onExperiment)
        await options.onExperiment(flag, record, "running");
      log.snapshot = { generations, flag, prompt: c.prompt, simulated: true };
      log.setPhase("traffic");
      checkpointState("traffic");
      record.visits = await runTrafficAgent(
        { ...opts, evolutionGeneration: generation },
        flag,
        passed,
        champion,
        log,
      );
      log.setPhase("analysing");
      const result = await waitForResults(
        opts,
        flag.experimentId,
        c.resultsWaitMs,
        undefined,
        Math.ceil(c.trafficN * 0.98),
      );
      const selection = selectGeneration(
        result,
        c,
        passed.map((p) => p.spec),
        champion,
      );
      const panelEligible = passed.map(p => p.spec).filter(p => !selection.killed.includes(p.id));
      if (record.panelFitness && completePanelFitness(panelEligible, record.panelFitness)) {
        selection.parents = panelParents(selection.parents, panelEligible, record.panelFitness);
        log.emit("conductor", "info", "SIMULATED panel completion used for mutation-parent fitness only; Flagsmith statistical winner unchanged");
      }
      record.recommendation = selection.recommendation;
      checkpointState("analysing");
      bestObservedLift =
        selection.arms.find((a) => a.key !== "control")?.lift ??
        bestObservedLift;
      Object.assign(record, {
        selection: {
          parents: selection.parents.map((p) => p.id),
          killed: selection.killed,
          unselected: selection.unselected,
          arms: selection.arms,
          improvement: selection.improvement,
        },
      });
      log.emit(
        "analyst",
        "info",
        `Generation ${generation}: parents ${selection.parents.map((p) => p.id).join(" + ") || "none"}; CI-proven losers ${selection.killed.length}; ${selection.unselected.length} unselected (not proven harmful)`,
        { arms: selection.arms },
      );
      log.snapshot = {
        generations,
        flag,
        recommendation: record.recommendation,
        prompt: c.prompt,
        simulated: true,
      };
      log.writeLive();
      if (options.onExperiment)
        await options.onExperiment(flag, record, "results");
      if (selection.parents.length < 2) {
        stopReason = "insufficient-results-no-breeding";
        break;
      }
      parents = selection.parents;
      champion = selection.champion;
      if (selection.improvement != null) {
        plateau = 0;
        lastImprovement = selection.improvement;
      } else plateau++;
      log.emit(
        "conductor",
        "info",
        `Champion ${champion?.id ?? "original control"}; no-demonstrated-improvement streak ${plateau}/${c.patience}`,
      );
      if (generation >= c.minGenerations && plateau >= c.patience) {
        stopReason = "plateau-no-demonstrated-improvement";
        break;
      }
    }
    if (active) {
      await pauseExperiment(
        http,
        opts.environmentKey,
        active.experimentId,
        log,
      );
      active = undefined;
    }
    const last = generations.at(-1)!;
    const championRecord = [...generations]
      .reverse()
      .find(
        (g) =>
          g.recommendation?.kind === "winner" &&
          g.recommendation.arm === champion?.id,
      );
    const approvalRecord =
      last.recommendation?.kind === "winner" ? last : (championRecord ?? last);
    if (approvalRecord !== last)
      log.emit(
        "approval",
        "info",
        `Latest generation is inconclusive; retained champion ${champion?.id} from generation ${approvalRecord.generation} is proposed for human approval (no later improvement claimed)`,
      );
    const championArm = approvalRecord.recommendation?.arms.find(
      (a) => a.key === champion?.id,
    );
    if (championArm?.lift != null) lastImprovement = championArm.lift;
    const paused = !c.apply
      ? { phase: "idle" as const }
      : last.passed.length
        ? pauseForHumanApproval(log, {
            ...approvalRecord,
            recommendation: approvalRecord.recommendation,
            generation: approvalRecord.generation,
          })
        : { phase: "aborted" as const };
    const state = {
      phase: paused.phase,
      siteUrl: opts.siteUrl,
      flagName: opts.flagName,
      metricEvent: opts.metricEvent,
      threshold: c.threshold,
      generations,
      events: log.events,
      recommendation: approvalRecord.recommendation,
      flag: approvalRecord.flag,
      timeSaved: measureEvolutionTimeSaved(
        Date.now() - started,
        generations.length,
        generations.reduce((n, g) => n + g.candidates.length, 0),
      ),
      startedAt: new Date(started).toISOString(),
      finishedAt: new Date().toISOString(),
      evolution: {
        config: c,
        stopReason,
        champion: champion?.id ?? "original-control",
        counters,
        simulated: true,
      },
    };
    mkdirSync(dataDir(), { recursive: true });
    writeFileSync(statePath(), JSON.stringify(state, null, 2));
    log.snapshot = state;
    log.writeLive();
    const gated = generations.reduce((n, g) => n + g.gated.length, 0);
    const killed = generations.reduce((n, g) => n + g.rejected.length, 0);
    return {
      score: lastImprovement ?? bestObservedLift,
      metrics: {
        bestArmLiftVsControl: lastImprovement ?? bestObservedLift,
        liftReferenceExperimentId: approvalRecord.flag?.experimentId ?? null,
        acceptedChampionLift: lastImprovement,
        gateKillRate: gated ? killed / gated : 0,
        generationsToPlateau: generations.length,
        llmCalls: counters.llmCalls,
        llmCacheHits: counters.cacheHits,
        flagsmithRequestsScope: resume
          ? "resume invocation only"
          : "entire invocation",
        flagsmithRequests:
          FlagsmithHttp.requestCount -
          requestsStart +
          opts.requestCounter.count,
        stopReason,
        simulated: true,
        mutatorSources: [
          ...new Set(
            generations.flatMap((g) =>
              g.candidates.map(
                (candidate) =>
                  (candidate as { lineage?: { source: string } }).lineage
                    ?.source,
              ),
            ),
          ),
        ],
        statePath: statePath(),
        phase: state.phase,
        experimentId: approvalRecord.flag?.experimentId ?? null,
      },
      state,
    };
  } finally {
    // Freeze experiment allocation when the process exits; never restart completed experiments.
    if (active)
      await pauseExperiment(
        http,
        opts.environmentKey,
        active.experimentId,
        log,
      ).catch(() =>
        log.emit(
          "flag",
          "warn",
          `Could not pause experiment ${active!.experimentId}`,
        ),
      );
    await browser.close();
    if (site && !site.reused) await site.close();
    if (ui) await ui.close();
  }
}
