import { mkdirSync, writeFileSync } from "node:fs";
import {
  NEEDS,
  traitName,
  segmentName,
  flagName,
} from "../runtime/l3-needs.js";
import { settings, admin, rows } from "./l3-v2-admin.mjs";
export const experimentName = "lift_l3_experiment";
export const marker = "Lift L3 v2 · SIMULATED evaluation";
export function segmentPayload(project, need) {
  return {
    name: segmentName(need),
    description: `${marker}. Transient ${traitName(need)} = true. No diagnosis.`,
    project: Number(project),
    rules: [
      {
        type: "ALL",
        conditions: [],
        rules: [
          {
            type: "ANY",
            rules: [],
            conditions: [
              { operator: "EQUAL", property: traitName(need), value: "true" },
            ],
          },
        ],
      },
    ],
  };
}
export async function bootstrap(s = settings()) {
  if (!s.key || s.key.startsWith("ser."))
    throw new Error("A public Flagsmith client environment key is required");
  const request = admin(s),
    created = { segments: [], flags: [] };
  async function feature(name, multi = false) {
    let found = rows(
      await request(
        "GET",
        `projects/${s.project}/features/?search=${encodeURIComponent(name)}`,
      ),
    ).find((f) => f.name === name);
    if (found && !found.description?.includes(marker))
      throw new Error(`Refusing to overwrite foreign flag ${name}`);
    if (!found)
      found = await request("POST", `projects/${s.project}/features/`, {
        name,
        type: multi ? "MULTIVARIATE" : "STANDARD",
        default_enabled: multi,
        initial_value: multi ? JSON.stringify({ adapt: false }) : "true",
        description: marker,
        ...(multi ? { multivariate_options: [] } : {}),
      });
    created.flags.push({ id: found.id, name });
    return found;
  }
  for (const need of NEEDS) {
    const payload = segmentPayload(s.project, need);
    let segment = rows(
      await request(
        "GET",
        `projects/${s.project}/segments/?search=${encodeURIComponent(payload.name)}`,
      ),
    ).find((x) => x.name === payload.name);
    if (segment && !segment.description?.includes(marker))
      throw new Error(`Refusing foreign segment ${payload.name}`);
    segment = segment
      ? await request("PUT", `projects/${s.project}/segments/${segment.id}/`, {
          ...payload,
          id: segment.id,
        })
      : await request("POST", `projects/${s.project}/segments/`, payload);
    const flag = await feature(flagName(need));
    const future =
      s.adminUrl.replace(/\/v1\/?$/, "") +
      `/__future__/environments/${s.key}/features/${flag.id}/`;
    await request("PATCH", future, {
      environment_default: {
        enabled: false,
        value: { type: "string", value: "true" },
      },
      segment_overrides: [
        {
          segment: { id: segment.id },
          enabled: true,
          priority: 0,
          value: { type: "string", value: "true" },
        },
      ],
    });
    created.segments.push({
      id: segment.id,
      name: payload.name,
      need,
      trait: traitName(need),
      flag: flagName(need),
    });
  }
  const flag = await feature(experimentName, true);
  let options = rows(
    await request(
      "GET",
      `projects/${s.project}/features/${flag.id}/mv-options/`,
    ),
  );
  for (const adapt of [false, true])
    if (!options.some((o) => o.string_value === JSON.stringify({ adapt })))
      options.push(
        await request(
          "POST",
          `projects/${s.project}/features/${flag.id}/mv-options/`,
          {
            type: "unicode",
            string_value: JSON.stringify({ adapt }),
            key: adapt ? "calm" : "original",
            default_percentage_allocation: 0,
            feature: flag.id,
          },
        ),
      );
  const metrics = [];
  for (const [event, name, direction] of [
    ["lift_l3_task_complete", "SIMULATED task completion", "up"],
    ["lift_l3_abandon", "SIMULATED abandonment", "down"],
  ]) {
    let metric = rows(
      await request("GET", `environments/${s.key}/experiment-metrics/`),
    ).find((m) => m.definition?.event === event);
    if (!metric)
      metric = await request(
        "POST",
        `environments/${s.key}/experiment-metrics/`,
        {
          name,
          description: marker,
          aggregation: "occurrence",
          direction,
          definition: { version: 1, event },
        },
      );
    metrics.push(metric);
  }
  let experiment = rows(
    await request(
      "GET",
      `environments/${s.key}/experiments/?q=${experimentName}`,
    ),
  ).find(
    (e) =>
      (typeof e.feature === "number" ? e.feature : e.feature?.id) === flag.id &&
      e.status !== "completed",
  );
  if (experiment && process.argv.includes("--replace-experiment")) {
    await request(
      "PATCH",
      `environments/${s.key}/experiments/${experiment.id}/`,
      {
        hypothesis:
          "Engineering pilot retired to establish a native control group. No outcome inference or winning-arm claim.",
      },
    );
    await request(
      "POST",
      `environments/${s.key}/experiments/${experiment.id}/complete/`,
      { rollout_decision: "control" },
    );
    experiment = null;
  }
  if (!experiment) {
    const payload = {
      feature: flag.id,
      name: "L3 v2 calm mode · SIMULATED overload personas · native control",
      hypothesis:
        "Reducing observed sensory barriers raises task completion and reduces abandonment for simulated overload personas. Outcomes depend only on completed tasks.",
      metrics: metrics.map((m, i) => ({
        metric: m.id,
        expected_direction: i ? "decrease" : "increase",
      })),
      experiment_rollout: {
        enabled: true,
        rollout_percentage: 100,
        feature_state_value: {
          type: "string",
          value: JSON.stringify({ adapt: false }),
        },
        multivariate_feature_state_values: options.map((o) => ({
          multivariate_feature_option: o.id,
          percentage_allocation:
            o.string_value === JSON.stringify({ adapt: true }) ? 50 : 0,
        })),
      },
    };
    experiment = await request(
      "POST",
      `environments/${s.key}/experiments/`,
      payload,
    );
  }
  if (experiment.status !== "running")
    experiment = await request(
      "POST",
      `environments/${s.key}/experiments/${experiment.id}/start/`,
    );
  mkdirSync("data", { recursive: true });
  mkdirSync("demo/l3", { recursive: true });
  const connection = {
    flagsmithApiUrl: s.apiUrl,
    flagsmithEnvironmentKey: s.key,
    summaryUrl: "/__lift/l3-summary",
  };
  writeFileSync(
    "demo/l3/config.json",
    JSON.stringify(connection, null, 2) + "\n",
  );
  const envs = rows(
    await request("GET", `projects/${s.project}/environments/`),
  );
  const environment = envs.find((e) => String(e.id) === String(s.environment));
  const state = {
    ...created,
    experiment: {
      id: experiment.id,
      flagId: flag.id,
      flagName: experimentName,
      status: experiment.status,
    },
    metrics: metrics.map((m) => ({ id: m.id, name: m.name })),
    project: s.project,
    environment: s.environment,
    environmentUuid: environment?.uuid,
    dashboard: s.dashboard,
    source: "SIMULATED",
  };
  writeFileSync("data/l3-v2-state.json", JSON.stringify(state, null, 2) + "\n");
  return state;
}
if (import.meta.url === `file://${process.argv[1]}`)
  bootstrap()
    .then((s) => console.log(JSON.stringify(s, null, 2)))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
