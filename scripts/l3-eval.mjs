import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { NEEDS, validateConfig, needScores } from "../runtime/l3-needs.js";
import { initialHysteresis, stepHysteresis } from "../runtime/l3-state.js";
export function evaluateTraces(config, traces) {
  validateConfig(config);
  if (!traces.length) throw new Error("No labelled traces");
  const hits = Object.fromEntries(NEEDS.map((n) => [n, 0])),
    totals = { ...hits };
  let calmTicks = 0,
    falseTicks = 0,
    flaps = 0;
  const entries = [],
    exits = [];
  for (const trace of traces) {
    if (
      trace.version !== 1 ||
      !Array.isArray(trace.labels) ||
      !Array.isArray(trace.events) ||
      !Array.isArray(trace.contexts) ||
      !Number.isFinite(trace.durationMs) ||
      trace.durationMs <= 0
    )
      throw new Error("Invalid trace");
    const machines = Object.fromEntries(
      NEEDS.map((n) => [n, initialHysteresis()]),
    );
    const transitions = Object.fromEntries(NEEDS.map((n) => [n, []]));
    let context = {};
    let ci = 0,
      ei = 0;
    const events = [...trace.events].sort((a, b) => a.t - b.t),
      contexts = [...trace.contexts].sort((a, b) => a.t - b.t);
    let window = [];
    for (let t = 0; t <= trace.durationMs; t += config.tickMs) {
      while (ci < contexts.length && contexts[ci].t <= t)
        context = { ...contexts[ci++] };
      while (ei < events.length && events[ei].t <= t) window.push(events[ei++]);
      window = window
        .filter((e) => e.t >= t - config.windowMs)
        .slice(-config.sampleLimit);
      const { scores } = needScores(window, context, t, config);
      const truth = trace.labels
        .filter((l) => t >= l.from && t < l.to)
        .flatMap((l) => l.needs);
      for (const need of NEEDS) {
        const result = stepHysteresis(
          machines[need],
          scores[need],
          t,
          config.hysteresis,
        );
        machines[need] = result.state;
        if (result.event !== "none")
          transitions[need].push({ t, on: result.event === "enter" });
        if (truth.includes(need)) {
          totals[need]++;
          if (result.state.overstimulated) hits[need]++;
        }
      }
      // Calm-only traces provide the FPR; recovery is measured separately, not counted as a false alarm.
      if (!trace.labels.length) {
        calmTicks++;
        if (NEEDS.some((n) => machines[n].overstimulated)) falseTicks++;
      }
    }
    for (const need of NEEDS) {
      const spans = trace.labels.filter((l) => l.needs.includes(need));
      for (const span of spans) {
        const enter = transitions[need].find(
          (e) => e.on && e.t >= span.from && e.t < span.to,
        );
        if (enter) entries.push(enter.t - span.from);
        const exit = transitions[need].find((e) => !e.on && e.t >= span.to);
        if (exit) exits.push(exit.t - span.to);
      }
      const expected = spans.length * 2;
      flaps += Math.max(0, transitions[need].length - expected);
    }
  }
  const recall = Object.fromEntries(
    NEEDS.map((n) => [n, totals[n] ? hits[n] / totals[n] : null]),
  );
  const mean = (arr) =>
    arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  const macro = mean(Object.values(recall).filter((v) => v !== null)) || 0;
  const fpr = calmTicks ? falseTicks / calmTicks : null;
  return {
    score: Math.max(0, 100 * (macro - (fpr ?? 1)) - 0.5 * flaps),
    metrics: {
      detectionRecallPerNeedState: recall,
      falsePositiveRate: fpr,
      flapCount: flaps,
      timeToEnterMs: mean(entries),
      timeToExitMs: mean(exits),
      entriesMeasured: entries.length,
      exitsMeasured: exits.length,
      traces: traces.length,
      calmTicks,
    },
    source:
      "SIMULATED labelled corpus; tuning evidence only, not clinical validation",
  };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const arg = (k) => {
      const i = process.argv.indexOf(k);
      if (i < 0 || !process.argv[i + 1]) throw new Error(`Required ${k}`);
      return process.argv[i + 1];
    };
    const config = JSON.parse(readFileSync(resolve(arg("--config")), "utf8"));
    const dir = resolve(arg("--traces"));
    const traces = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(resolve(dir, f), "utf8")));
    console.log(JSON.stringify(evaluateTraces(config, traces)));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
