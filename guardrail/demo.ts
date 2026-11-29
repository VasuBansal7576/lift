/** Dedicated loopback-only, SIMULATED checkout demonstration. Never touches other flags. */
import { createServer } from "node:http";
import {
  readFile,
  writeFile,
  mkdir,
  mkdtemp,
  rm,
  appendFile,
} from "node:fs/promises";
import { resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import dotenv from "dotenv";
import { Admin, digest, snapshot } from "./admin.ts";
import { requireApproval } from "./proposals.ts";
import { Flagsmith, LocalFileHandler } from "@flagsmith/nodejs";
import { parseArgs } from "node:util";
dotenv.config({ path: resolve(homedir(), ".config/lift/lift.env") });
const { values: v } = parseArgs({
  options: {
    setup: { type: "boolean" },
    "finish-setup": { type: "boolean" },
    port: { type: "string" },
    out: { type: "string" },
  },
});
const p = "LIFT_SELFHOST_FLAGSMITH_",
  base = process.env[p + "ADMIN_API_URL"]!,
  key = process.env[p + "ENVIRONMENT_KEY"]!,
  project = Number(process.env[p + "PROJECT_ID"]);
if (new URL(base).hostname !== "127.0.0.1")
  throw new Error(
    "Demo accepts only the authorized loopback self-hosted Admin API",
  );
const admin = new Admin(base, process.env[p + "ADMIN_API_TOKEN"]!),
  flag = "checkout_redesign_s13",
  out = resolve(v.out ?? "guardrail/output/demo");
await mkdir(out, { recursive: true });
if (v.setup || v["finish-setup"]) {
  const existing = await admin.list<{
    name: string;
    id: number;
    description: string;
    multivariate_options: Array<{
      id: number;
    }>;
  }>(`projects/${project}/features/`);
  const own = existing.find((f) => f.name === flag);
  if (
    own &&
    (!v["finish-setup"] ||
      !own.description.includes("Created by Lift Guardrail S13 demo."))
  )
    throw new Error(
      "Dedicated flag exists; explicit --finish-setup required for this demo-owned resource",
    );
  if (v["finish-setup"] && !own) throw new Error("No partial setup exists");
  const metric = {
    name: "SIMULATED checkout_redesign_s13 completion",
    description:
      "No real customer traffic. Reserved for SIMULATED checkout tasks.",
    aggregation: "occurrence",
    direction: "up",
    definition: { version: 1, event: "checkout_redesign_s13_completed" },
  };
  const plan = {
    mode: own ? "finish-existing" : "create",
    existingFeature: own ?? null,
    metric,
    label: "SIMULATED",
    baseUrl: admin.baseUrl,
    project,
    environmentKey: key,
    flag,
    feature: {
      name: flag,
      type: "MULTIVARIATE",
      default_enabled: true,
      initial_value: "A",
      description:
        "SIMULATED checkout redesign. Variant B is intentionally pointer-only; no real customer traffic. Created by Lift Guardrail S13 demo.",
      multivariate_options: [
        {
          type: "unicode",
          string_value: "B",
          default_percentage_allocation: 0,
        },
      ],
    },
    experiment: {
      name: "SIMULATED checkout redesign · access guardrail",
      hypothesis:
        "SIMULATED Panel tests whether a polished pointer-only checkout locks out keyboard and screen-reader agents. No real customer conversion events.",
    },
  };
  const id = digest(plan).slice(0, 20);
  await writeFile(
    resolve(out, "setup-plan.json"),
    JSON.stringify({ ...plan, id }, null, 2),
    { mode: 0o600 },
  );
  await requireApproval(
    id,
    `Create ONLY ${flag} at 0% candidate traffic and its draft SIMULATED experiment on loopback.\n${JSON.stringify(plan.feature)}\nPlan: ${resolve(out, "setup-plan.json")}`,
  );
  const check = (
    await admin.list<{
      name: string;
    }>(`projects/${project}/features/`)
  ).find((f) => f.name === flag);
  if (digest(check ?? null) !== digest(own ?? null))
    throw new Error("Setup scope changed; refusing");
  const audit = async (event: string, detail: unknown) =>
    appendFile(
      resolve(out, "setup-audit.jsonl"),
      JSON.stringify({
        label: "SIMULATED",
        at: new Date().toISOString(),
        id,
        event,
        detail,
      }) + "\n",
      { mode: 0o600 },
    );
  await audit("approved", { flag });
  const f =
    own ??
    (await admin.request<{
      id: number;
      multivariate_options: Array<{
        id: number;
      }>;
    }>("POST", `projects/${project}/features/`, plan.feature));
  await audit(own ? "existing_demo_flag_verified" : "flag_created", {
    id: f.id,
  });
  const m = await admin.request<{
    id: number;
  }>("POST", `environments/${key}/experiment-metrics/`, metric);
  await audit("metric_created", { id: m.id });
  const experiment = await admin.request<{
    id: number;
  }>("POST", `environments/${key}/experiments/`, {
    ...plan.experiment,
    feature: f.id,
    metrics: [{ metric: m.id, expected_direction: "increase" }],
    experiment_rollout: {
      enabled: true,
      rollout_percentage: 100,
      feature_state_value: { type: "string", value: "A" },
      multivariate_feature_state_values: f.multivariate_options.map((o) => ({
        multivariate_feature_option: o.id,
        percentage_allocation: 0,
      })),
    },
  });
  await audit("draft_experiment_created", { id: experiment.id });
  await writeFile(
    resolve(out, "resources.json"),
    JSON.stringify(
      {
        label: "SIMULATED",
        flag,
        featureId: f.id,
        experimentId: experiment.id,
      },
      null,
      2,
    ),
  );
  console.log(
    `Created ${flag}; feature ${f.id}; draft SIMULATED experiment ${experiment.id}. B remains at 0%.`,
  );
} else {
  const s = await snapshot(admin, {
    baseUrl: admin.baseUrl,
    project,
    environmentKey: key,
    flag,
  });
  const api = (process.env[p + "API_URL"] ?? base).replace(/\/$/, "") + "/";
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${v.port ?? 4360}`);
      if (url.pathname === "/terminal") {
        res.setHeader("Content-Type", "text/html");
        res.end(await readFile(new URL("./terminal.html", import.meta.url)));
        return;
      }
      if (url.pathname === "/terminal.txt") {
        res.setHeader("Content-Type", "text/plain");
        res.end(await readFile(resolve(out, "approval-terminal.txt")));
        return;
      }
      if (url.pathname === "/config.json") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ api, key, flag }));
        return;
      }
      if (url.pathname === "/evaluate") {
        const need = url.searchParams.get("need") ?? "",
          identifier = url.searchParams.get("id") ?? "simulated-visitor";
        if (
          ![
            "screen_reader",
            "keyboard",
            "motor",
            "low_vision",
            "cognitive",
            "",
          ].includes(need)
        )
          throw new Error("Unknown need");
        const response = await fetch(new URL("environment-document/", api), {
          headers: { "X-Environment-Key": process.env[p + "SERVER_KEY"]! },
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error("Environment document unavailable");
        const doc = await response.text(),
          dir = await mkdtemp(resolve(tmpdir(), "s13-eval-"));
        let sdk: Flagsmith | undefined;
        try {
          const path = resolve(dir, "environment.json");
          await writeFile(path, doc, { mode: 0o600 });
          sdk = new Flagsmith({
            offlineMode: true,
            offlineHandler: new LocalFileHandler(path),
            enableAnalytics: false,
            enableEvents: false,
          });
          const flags = await sdk.getIdentityFlags(
            identifier,
            need ? { lift_need: { value: need, transient: true } } : {},
            true,
          );
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              label: "SIMULATED",
              source: "Flagsmith offline SDK · fresh environment document",
              need: need || "none",
              variant: flags.getFeatureValue(flag),
              enabled: flags.isFeatureEnabled(flag),
            }),
          );
        } finally {
          await sdk?.close();
          await rm(dir, { recursive: true, force: true });
        }
        return;
      }
      if (url.pathname === "/report.json") {
        res.setHeader("Content-Type", "application/json");
        res.end(await readFile(resolve(out, "report.json")));
        return;
      }
      if (url.pathname === "/guardrail.js") {
        res.setHeader("Content-Type", "text/javascript");
        res.end(
          await readFile(new URL("../dashboard/guardrail.js", import.meta.url)),
        );
        return;
      }
      if (url.pathname === "/scorecard") {
        const html = await readFile(
          new URL("../dashboard/guardrail.html", import.meta.url),
          "utf8",
        );
        res.setHeader("Content-Type", "text/html");
        res.end(
          html
            .replace('src="guardrail.js"', 'src="/guardrail.js"')
            .replace('id="guardrail-file"', 'id="guardrail-file"'),
        );
        return;
      }
      if (url.pathname === "/guardrail.json") {
        res.setHeader("Content-Type", "application/json");
        res.end(await readFile(resolve(out, "report.json")));
        return;
      }
      if (url.pathname !== "/") {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(await readFile(new URL("./demo.html", import.meta.url)));
    } catch {
      res.writeHead(503, { "Content-Type": "text/plain" });
      res.end("Demo unavailable; original page left unchanged.");
    }
  });
  const port = Number(v.port ?? 4360);
  if (port < 4360 || port > 4379) throw new Error("S13 ports are 4360–4379");
  server.listen(port, "127.0.0.1", () =>
    console.log(
      `SIMULATED checkout ${flag} (${s.feature.id}) at http://127.0.0.1:${port}; Ctrl-C closes server.`,
    ),
  );
  const close = () => server.close(() => process.exit());
  process.on("SIGTERM", close);
  process.on("SIGINT", close);
}
