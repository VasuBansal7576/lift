import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { NEEDS } from "../runtime/l3-needs.js";
export function generateTraces({ seed = 4180, count = 16 } = {}) {
  let x = seed >>> 0;
  const random = () => (x = (1664525 * x + 1013904223) >>> 0) / 2 ** 32;
  const traces = [];
  for (const need of ["calm", ...NEEDS])
    for (let i = 0; i < count; i++) {
      const start = 9000 + Math.round(random() * 3000),
        end = start + 22000 + Math.round(random() * 6000),
        duration = end + 40000;
      const events = [],
        contexts = [
          {
            t: 0,
            visible: true,
            taskActive: false,
            lastAction: 0,
            zoom: 1,
            fontPx: 16,
          },
        ];
      for (let t = 0; t < duration; t += 900 + random() * 2200)
        events.push({
          t,
          kind: "pointer",
          x: 120 + random() * 500,
          y: 80 + random() * 300,
        });
      for (let t = 0; t < duration; t += 2200 + random() * 4000)
        events.push({
          t,
          kind: "click",
          x: random() * 500,
          y: random() * 300,
          detail: random() < 0.15 ? 0 : 1,
        });
      const ctx = {
        t: start,
        visible: true,
        taskActive: true,
        lastAction: start,
        zoom: 1,
        fontPx: 16,
      };
      if (need === "overload") {
        if (i % 3 === 0) ctx.reducedMotion = true;
        else if (i % 3 === 1) ctx.reducedTransparency = true;
        else {
          ctx.demo = true;
          ctx.biometric = 82 + random() * 18;
        }
      }
      if (need === "reading_difficulty") {
        if (i % 4 === 0) ctx.contrast = true;
        else if (i % 4 === 1) ctx.forcedColors = true;
        else if (i % 4 === 2) ctx.zoom = 1.95 + random() * 0.7;
        else ctx.fontPx = 27 + random() * 7;
      }
      if (need === "time_pressure") ctx.deadline = true;
      if (need === "lost_memory") ctx.lastAction = start - 45000;
      contexts.push(ctx);
      for (let t = start; t < end; t += 150 + random() * 35) {
        if (need === "motor_difficulty")
          for (let k = 0; k < 6; k++)
            events.push({
              t: t + k * 22,
              kind: "pointer",
              x: 300 + (k % 2 ? 3 : -3) + random(),
              y: 250 + random() * 2,
            });
        if (need === "time_pressure")
          events.push({ t, kind: "scroll", y: (t - start) * 3.5 });
        if (need === "form_struggle" && Math.floor((t - start) / 150) % 4 === 0)
          events.push({ t, kind: i % 2 ? "backspace" : "formFailure" });
        if (need === "lost_memory" && Math.floor((t - start) / 150) % 20 === 0)
          events.push({ t, kind: "tabReturn" });
      }
      contexts.push({
        t: end,
        visible: true,
        taskActive: false,
        lastAction: end,
        zoom: 1,
        fontPx: 16,
      });
      events.sort((a, b) => a.t - b.t);
      traces.push({
        version: 1,
        id: `${need}-${seed}-${i}`,
        provenance: "SIMULATED synthetic trace; not a clinical dataset",
        durationMs: duration,
        events,
        contexts,
        labels:
          need === "calm" ? [] : [{ from: start, to: end, needs: [need] }],
      });
    }
  return traces;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? undefined : process.argv[i + 1];
  };
  const dir = resolve(arg("--out") || "data/l3-traces");
  mkdirSync(dir, { recursive: true });
  const traces = generateTraces({
    seed: Number(arg("--seed") || 4180),
    count: Number(arg("--count") || 16),
  });
  for (const trace of traces)
    writeFileSync(resolve(dir, `${trace.id}.json`), JSON.stringify(trace));
  console.log(
    JSON.stringify({
      source: "SIMULATED",
      directory: dir,
      traces: traces.length,
    }),
  );
}
