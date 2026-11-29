import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { runPanel } from "../../panel/index.ts";
import type { PersonaId, PanelConfig, PageFactory } from "../../panel/types.ts";
const out =
  process.argv[2] ?? "/Users/vasu/Desktop/lift-ops/proofs/s12/controls";
const provider = process.argv.includes("--llm") ? "ollama" : "heuristic";
const personas: PersonaId[] = [
  "low-vision",
  "blind",
  "keyboard",
  "cognitive",
  "tremor",
];
const config: Partial<PanelConfig> = {
  provider,
  maxSteps: 8,
  maxTimeMs: 30000,
  maxTokens: 12000,
  cognitive: {
    maxSteps: 8,
    maxTimeMs: 30000,
    maxTokens: 12000,
    distractionCost: 3,
  },
};
const styles =
  "body{font:18px system-ui;margin:20px;background:#fff;color:#111}button{font:inherit;background:#153c52;color:white;border:0;min-width:220px;min-height:72px;margin:8px}h1{font-size:24px}";
function fixture(persona: PersonaId, variant: "negative" | "fixed" | "plain") {
  const negative = variant === "negative";
  let controls = "<button onclick=\"location.href='/done'\">Continue</button>";
  if (persona === "keyboard" && negative)
    controls =
      '<div onclick="location.href=\'/done\'" style="background:#153c52;color:white;padding:24px;width:160px">Continue</div>';
  if (persona === "blind" && negative)
    controls =
      '<button onclick="location.href=\'/done\'"><svg width="24" height="24" aria-hidden="true"><path d="M0 12H24M12 0L24 12L12 24" stroke="white" fill="none"/></svg></button>';
  if (persona === "tremor" && variant !== "plain") {
    const size = negative ? 16 : 64;
    controls = `<div style="display:grid;grid-template-columns:repeat(3,${size}px);width:${size * 3}px;margin:80px;gap:0">${Array.from({ length: 9 }, (_, i) => `<button style="font:${negative ? 10 : 18}px system-ui;padding:0;margin:0;min-width:0;min-height:0;width:${size}px;height:${size}px;overflow:hidden" onclick="location.href='/${i === 4 ? "done" : "neighbour"}'">${i}</button>`).join("")}</div>`;
  }
  if (persona === "low-vision" && negative)
    controls =
      '<button style="font:11px system-ui;background:#fff;color:#ddd" onclick="location.href=\'/done\'">Continue</button>';
  if (persona === "cognitive" && variant !== "plain") {
    const flow = `<button id="advance" onclick="const n=Number(this.dataset.step||1);if(n>=4)location.href='/done';else {this.dataset.step=String(n+1);this.textContent='Continue step '+(n+1)}">Continue step 1</button>`;
    controls = negative
      ? `<dialog open aria-modal="true" style="margin:20px;position:static;background:#fff;color:#111;border:2px solid #111"><p role="timer">Time left: <span id="remaining">30</span> seconds</p>${flow}</dialog><script>const deadline=Date.now()+30000;setInterval(()=>{const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));document.getElementById("remaining").textContent=String(left);if(!left)document.getElementById("advance").disabled=true},1000)</script>`
      : flow;
  }
  return `<!doctype html><html lang="en"><title>Independent controls</title><style>${styles}</style><main><h1>Independent journey</h1>${controls}</main></html>`;
}
const selected = process.argv.indexOf("--persona");
const chosen =
  selected >= 0
    ? personas.filter((p) => process.argv[selected + 1].split(",").includes(p))
    : personas;
if (!chosen.length) throw new Error("Unknown control persona");
const summary = [];
for (const persona of chosen)
  for (const variant of ["negative", "fixed", "plain"] as const) {
    const factory: PageFactory = async (context) => {
      await context.route("http://control-panel.invalid/**", (route) =>
        route.fulfill({
          contentType: "text/html",
          body:
            new URL(route.request().url()).pathname === "/done"
              ? "<html><h1>Finished</h1></html>"
              : new URL(route.request().url()).pathname === "/neighbour"
                ? "<html><h1>Neighbour destination</h1></html>"
                : fixture(persona, variant),
        }),
      );
      const page = await context.newPage();
      await page.goto("http://control-panel.invalid/");
      return page;
    };
    const report = await runPanel({
      pageFactory: factory,
      personas: [persona],
      task: {
        description:
          persona === "tremor" ? "Activate the center target" : "Continue",
        success: { kind: "url", includes: "/done" },
      },
      seed: 12,
      config,
      outputDir: resolve(out, persona, variant),
    });
    const result = report.before.results[0];
    const entry = {
      persona,
      variant,
      expected: variant !== "negative",
      actual: result.rates
        ? result.rates.complete
          ? variant === "negative"
            ? (result.rates.completionRate ?? 1) >= 0.5
            : (result.rates.completionRate ?? 0) > 0.9
          : null
        : result.completion,
      rate: result.rates
        ? {
            completed: result.rates.completed,
            total: result.rates.total,
            completionRate: result.rates.completionRate,
            ci95: result.rates.ci95,
            complete: result.rates.complete,
          }
        : undefined,
      steps: result.steps,
      timeMs: result.timeMs,
      planner: result.planner,
      reason: result.failureReason,
      path: report.jsonPath,
    };
    summary.push(entry);
    console.log(JSON.stringify(entry));
  }
await mkdir(out, { recursive: true });
await writeFile(
  resolve(out, "summary.json"),
  JSON.stringify(
    {
      label: "SIMULATED",
      provider,
      seed: 12,
      matched: summary.filter((r) => r.expected === r.actual).length,
      total: summary.length,
      results: summary,
    },
    null,
    2,
  ),
);
if (summary.some((r) => r.expected !== r.actual)) process.exitCode = 1;
