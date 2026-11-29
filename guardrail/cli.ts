import {
  allocationVariants,
  selectExperimentAllocation,
} from "./allocations.ts";
import { parseArgs } from "node:util";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { homedir } from "node:os";
import { Admin, snapshot, digest } from "./admin.ts";
import { config, thompsonWeights } from "./stats.ts";
import { localEvaluation } from "./evaluation.ts";
import { scan } from "./scan.ts";
import { panelSourceRevision } from "./panel-revision.ts";
import { applyProposal, propose } from "./proposals.ts";
import type { PanelTask } from "../panel/types.ts";
import type { Proposal, Report, RunPanel, Scope } from "./types.ts";
const options = {
  experiment: { type: "string" },
  project: { type: "string" },
  organisation: { type: "string" },
  flag: { type: "string" },
  url: { type: "string" },
  task: { type: "string" },
  "success-text": { type: "string" },
  "success-url": { type: "string" },
  "success-ax": { type: "string" },
  "success-role": { type: "string" },
  "allow-local-mutations": { type: "boolean" },
  "evaluation-url": { type: "string" },
  "admin-url": { type: "string" },
  environment: { type: "string" },
  config: { type: "string" },
  "panel-config": { type: "string" },
  "panel-module": { type: "string" },
  out: { type: "string" },
  selfhost: { type: "boolean" },
  "allow-remote": { type: "boolean" },
  "confirm-prod": { type: "boolean" },
  list: { type: "boolean" },
  apply: { type: "string" },
  approve: { type: "string" },
  report: { type: "string" },
  thompson: { type: "boolean" },
  need: { type: "string" },
  dashboard: { type: "boolean" },
  help: { type: "boolean" },
  verbose: { type: "boolean" },
} as const;
export async function main() {
  const { values: v } = parseArgs({ options, strict: true });
  if (v.help) {
    console.log(
      `Lift Guardrail — SIMULATED Panel, read-only by default\nScan: npm run guardrail -- --selfhost --project ID --flag NAME --url URL --task TEXT --success-text TEXT\nDiscovery: --list --organisation ID [--project ID] [--environment PUBLIC_KEY]\nDefault output is compact; --verbose prints full objects. Full report/proposal JSON stays on disk.\nTunables: --config guardrail/config.json --panel-config FILE --out DIR --dashboard\nReweight proposal (dry-run): --report FILE --thompson [--experiment ID]\nApply: --apply PROPOSAL.json --approve HASH (then type APPROVE HASH at an interactive TTY)\nFlagsmith tokens come only from ~/.config/lift/lift.env or process env; never CLI arguments.\nRemote writes additionally need --allow-remote; production-named environments need --confirm-prod.\nFor browser remote evaluation. Server/local SDKs require an adapter. No real experiment events are sent.`,
    );
    return;
  }
  dotenv.config({
    path: resolve(homedir(), ".config/lift/lift.env"),
    quiet: true,
  } as dotenv.DotenvConfigOptions);
  const prefix = v.selfhost ? "LIFT_SELFHOST_FLAGSMITH_" : "FLAGSMITH_";
  const adminUrl =
    v["admin-url"] ??
    process.env[prefix + "ADMIN_API_URL"] ??
    "https://api.flagsmith.com/api/v1";
  const token = process.env[prefix + "ADMIN_API_TOKEN"];
  if (!token) throw new Error(`Missing ${prefix}ADMIN_API_TOKEN`);
  const admin = new Admin(adminUrl, token),
    out = resolve(v.out ?? "guardrail/output");
  await mkdir(out, { recursive: true });
  if (v.apply) {
    const remote = !["127.0.0.1", "localhost", "[::1]"].includes(
      new URL(admin.baseUrl).hostname,
    );
    if (remote && !v["allow-remote"])
      throw new Error(
        "Remote writes require --allow-remote plus typed approval",
      );
    const p = JSON.parse(await readFile(v.apply, "utf8")) as Proposal;
    const env = await admin.get<{
      name: string;
    }>(`environments/${encodeURIComponent(p.snapshot.scope.environmentKey)}/`);
    if (/prod|live/i.test(env.name) && !v["confirm-prod"])
      throw new Error(
        "Production-named environment requires --confirm-prod plus typed approval",
      );
    if (v.approve !== p.id)
      throw new Error("--approve must match proposal hash");
    await applyProposal(admin, p, resolve(out, "audit.jsonl"));
    console.log(
      `SIMULATED proposal ${p.id} applied; audit ${resolve(out, "audit.jsonl")}`,
    );
    return;
  }
  const project = Number(v.project ?? process.env[prefix + "PROJECT_ID"]);
  const environmentKey =
    v.environment ?? process.env[prefix + "ENVIRONMENT_KEY"];
  if (v.list) {
    const organisation =
      v.organisation ?? process.env[prefix + "ORGANISATION_ID"];
    const result: Record<string, unknown> = {
      label: "SIMULATED",
      mode: "read-only",
    };
    if (organisation)
      result.projects = await admin.list(
        `projects/?organisation=${encodeURIComponent(organisation)}`,
      );
    if (project) {
      result.flags = await admin.list(`projects/${project}/features/`);
      result.environments = (
        await admin.list<{
          name: string;
          id: number;
        }>(`projects/${project}/environments/`)
      ).map((e) => ({ id: e.id, name: e.name }));
    }
    if (environmentKey)
      result.experiments = await admin.list(
        `environments/${encodeURIComponent(environmentKey)}/experiments/`,
      );
    if (!v.verbose) {
      if (Array.isArray(result.projects))
        result.projects = result.projects.map(
          (p: { id: number; name: string }) => ({ id: p.id, name: p.name }),
        );
      if (Array.isArray(result.flags))
        result.flags = result.flags.map(
          (f: {
            id: number;
            name: string;
            type: string;
            multivariate_options?: unknown[];
          }) => ({
            id: f.id,
            name: f.name,
            type: f.type,
            variants: f.multivariate_options?.length ?? 0,
          }),
        );
      if (Array.isArray(result.experiments))
        result.experiments = result.experiments.map(
          (e: {
            id: number;
            name: string;
            status: string;
            feature: number | { id: number };
          }) => ({
            id: e.id,
            name: e.name,
            status: e.status,
            feature: typeof e.feature === "number" ? e.feature : e.feature.id,
          }),
        );
    }
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (v.thompson) {
    if (v.need && v.need !== "overall")
      throw new Error(
        "Global Thompson weights use overall only; per-need winners use segment proposals",
      );
    if (!v.report) throw new Error("--report required");
    const r = JSON.parse(await readFile(v.report, "utf8")) as Report;
    if (r.label !== "SIMULATED")
      throw new Error("Only SIMULATED report supported");
    const card = r.cards.find((c) => c.need === (v.need ?? "overall"));
    if (!card) throw new Error("Unknown need");
    const target = await selectExperimentAllocation(
      admin,
      r.snapshot,
      v.experiment,
    );
    const p = propose(
      r.snapshot,
      {
        kind: "reweight",
        experiment: target,
        weights: thompsonWeights(
          allocationVariants(r.snapshot, target),
          card,
          r.config.maxStepPoints,
        ),
      },
      `Thompson allocation for ${card.need}; ${card.decision.reason}`,
      r.config.maxStepPoints,
      r.gates,
      digest(r),
    );
    await writeFile(
      resolve(out, `proposal-${p.id}.json`),
      JSON.stringify(p, null, 2),
    );
    console.log(
      JSON.stringify(
        v.verbose
          ? p
          : {
              label: p.label,
              id: p.id,
              kind: p.action.kind,
              action: p.action,
              proposal: resolve(out, `proposal-${p.id}.json`),
            },
        null,
        2,
      ),
    );
    return;
  }
  if (!project || !environmentKey || !v.flag || !v.url || !v.task)
    throw new Error(
      "--project, --environment, --flag, --url and --task are required (project/environment may come from env)",
    );
  const url = new URL(v.url);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Invalid target URL");
  if (
    v["allow-local-mutations"] &&
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new Error(
      "Mutating Panel tasks are restricted to explicit local demos",
    );
  const success: PanelTask["success"] = v["success-text"]
    ? { kind: "text", includes: v["success-text"] }
    : v["success-url"]
      ? { kind: "url", includes: v["success-url"] }
      : v["success-ax"]
        ? {
            kind: "accessibility",
            name: v["success-ax"],
            role: v["success-role"],
          }
        : (null as never);
  if (!success)
    throw new Error(
      "An independent --success-text, --success-url or --success-ax is required",
    );
  const scope: Scope = {
      baseUrl: admin.baseUrl,
      project,
      environmentKey,
      flag: v.flag,
      ...(v.experiment ? { experiment: Number(v.experiment) } : {}),
    },
    s = await snapshot(admin, scope);
  const c = config(
    v.config ? JSON.parse(await readFile(v.config, "utf8")) : {},
  );
  const modulePath = v["panel-module"]
    ? pathToFileURL(resolve(v["panel-module"])).href
    : new URL("../panel/index.ts", import.meta.url).href;
  let runPanel: RunPanel;
  try {
    ({ runPanel } = await import(modulePath));
  } catch {
    throw new Error(
      "Persona Panel runtime not installed yet. Integrate S12 or pass --panel-module /trusted/path/panel/index.ts; test doubles are tests only.",
    );
  }
  if (typeof runPanel !== "function") throw new Error("Invalid Panel runtime");
  const panelRevision = await panelSourceRevision(fileURLToPath(modulePath));
  const evaluationUrl =
    v["evaluation-url"] ??
    process.env[prefix + "API_URL"] ??
    "https://edge.api.flagsmith.com/api/v1/";
  let evaluator: Awaited<ReturnType<typeof localEvaluation>> | undefined;
  try {
    if (process.env[prefix + "SERVER_KEY"])
      evaluator = await localEvaluation(
        evaluationUrl,
        process.env[prefix + "SERVER_KEY"]!,
      );
  } catch {
    console.error(
      "Local identity evaluation unavailable; flags GET scans still supported, identity scans will report infrastructure errors.",
    );
  }
  let report: Report;
  try {
    report = await scan({
      snapshot: s,
      url: v.url,
      task: {
        description: v.task,
        success,
        allowMutations: !!v["allow-local-mutations"],
      },
      evaluationUrl,
      evaluateIdentity: evaluator?.evaluate,
      config: c,
      runPanel,
      panelRevision,
      outputDir: out,
      panelConfig: v["panel-config"]
        ? JSON.parse(await readFile(v["panel-config"], "utf8"))
        : undefined,
    });
  } finally {
    await evaluator?.close();
  }
  const proposals: Proposal[] = [];
  let allocation: Awaited<ReturnType<typeof selectExperimentAllocation>>;
  let allocationAvailable = true;
  try {
    allocation = await selectExperimentAllocation(admin, s, v.experiment);
  } catch {
    allocationAvailable = false;
    console.error(
      "Native allocation target is ambiguous/unavailable. Segment proposals remain available; choose --experiment ID for hold/reweight proposals.",
    );
  }
  for (const breach of report.breaches) {
    const reason = `${breach.need}: ${breach.variant} GUARDRAIL BREACH; ${breach.reasons.join("; ")}. Best observed safety fallback, not a proven winner.`;
    if (
      breach.fallback &&
      (breach.fallback === "$control" ||
        report.gates.some((g) => g.variant === breach.fallback && g.passed))
    )
      proposals.push(
        propose(
          s,
          { kind: "segment", need: breach.need, variant: breach.fallback },
          reason,
          10,
          report.gates,
          digest(report),
        ),
      );
    if (breach.variant !== "$control" && allocationAvailable)
      proposals.push(
        propose(
          s,
          { kind: "hold", experiment: allocation, variant: breach.variant },
          reason,
          10,
          report.gates,
          digest(report),
        ),
      );
  }
  for (const card of report.cards) {
    if (
      card.need !== "overall" &&
      card.decision.status === "winner" &&
      card.decision.variant &&
      !report.breaches.some((b) => b.need === card.need) &&
      (card.decision.variant === "$control" ||
        report.gates.some(
          (g) => g.variant === card.decision.variant && g.passed,
        ))
    )
      proposals.push(
        propose(
          s,
          { kind: "segment", need: card.need, variant: card.decision.variant },
          `Per-need SIMULATED posterior winner for ${card.need}; ${card.decision.reason}`,
          10,
          report.gates,
          digest(report),
        ),
      );
  }
  for (const p of proposals)
    await writeFile(
      resolve(out, `proposal-${p.id}.json`),
      JSON.stringify(p, null, 2),
    );
  if (v.dashboard) {
    const path = fileURLToPath(
      new URL("../dashboard/guardrail.json", import.meta.url),
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(report, null, 2));
  }
  console.log(
    JSON.stringify(
      {
        label: "SIMULATED",
        mode: "read-only",
        status: report.breaches.length
          ? "GUARDRAIL BREACH"
          : "NO MEASURED BREACH",
        breaches: report.breaches,
        cards: v.verbose
          ? report.cards
          : report.cards.map((card) => ({
              need: card.need,
              decision: card.decision.status,
              winner: card.decision.variant,
              variants: Object.fromEntries(
                Object.entries(card.variants).map(([key, s]) => [
                  key,
                  {
                    completed: s.successes,
                    n: s.n,
                    rate: s.rate,
                    credibleInterval: s.ci.map((x) => Number(x.toFixed(4))),
                    probabilityBest: Number(s.probabilityBest.toFixed(4)),
                    errors: s.errors,
                    unknown: s.unknown ?? 0,
                    incomplete: !!s.incomplete,
                    ...(s.sampling
                      ? {
                          seededSamplingCI: s.sampling.ci95.map((x) =>
                            Number(x.toFixed(4)),
                          ),
                          samplingComplete: s.sampling.complete,
                        }
                      : {}),
                  },
                ]),
              ),
            })),
        gates: report.gates,
        proposals: proposals.map((p) => ({
          id: p.id,
          kind: p.action.kind,
          ...(p.action.kind === "segment"
            ? { need: p.action.need, variant: p.action.variant }
            : {
                experiment: p.action.experiment?.id,
                ...(p.action.kind === "hold"
                  ? { variant: p.action.variant }
                  : { weights: p.action.weights }),
              }),
        })),
        report: resolve(out, "report.json"),
      },
      null,
      2,
    ),
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : "Guardrail failed");
    process.exitCode = 1;
  });
