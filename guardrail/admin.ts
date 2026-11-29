import { createHash } from "node:crypto";
import type {
  Feature,
  FlagState,
  Scope,
  Snapshot,
  Value,
  Variant,
} from "./types.ts";
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  return value === undefined ? "null" : JSON.stringify(value);
}
export function digest(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(
      `Flagsmith Admin API refused request (${status}); response body suppressed`,
    );
  }
}
export class Admin {
  readonly baseUrl: string;
  constructor(
    baseUrl: string,
    private token: string,
    private transport: typeof fetch = fetch,
  ) {
    const u = new URL(baseUrl);
    if (u.username || u.password || u.search || u.hash)
      throw new Error("Invalid Admin URL");
    this.baseUrl = u.href.replace(/\/$/, "");
  }
  private url(path: string): string {
    const u = new URL(
      path.startsWith("http")
        ? path
        : this.baseUrl + "/" + path.replace(/^\//, ""),
    );
    if (
      u.origin !== new URL(this.baseUrl).origin ||
      !u.pathname.startsWith(
        new URL(this.baseUrl).pathname.replace(/\/v1$/, "") + "/",
      )
    )
      throw new Error("Cross-origin or out-of-scope Admin request refused");
    return u.href;
  }
  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.transport(this.url(path), {
      method,
      headers: {
        Authorization: `Api-Key ${this.token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new ApiError(r.status);
    if (r.status === 204) return null as T;
    return r.json() as Promise<T>;
  }
  get<T>(path: string) {
    return this.request<T>("GET", path);
  }
  async list<T>(path: string): Promise<T[]> {
    const rows: T[] = [],
      seen = new Set<string>();
    let next: string | null = path;
    while (next) {
      if (seen.has(next) || seen.size >= 100)
        throw new Error("Pagination loop or limit");
      seen.add(next);
      const data: unknown = await this.get(next);
      if (Array.isArray(data)) {
        rows.push(...(data as T[]));
        break;
      }
      const p = data as {
        results?: T[];
        next?: string | null;
      };
      if (!Array.isArray(p.results))
        throw new Error("Malformed Flagsmith list");
      rows.push(...p.results);
      next = p.next ?? null;
    }
    return rows;
  }
  future(env: string, id: number) {
    return (
      this.baseUrl.replace(/\/v1$/, "") +
      `/__future__/environments/${encodeURIComponent(env)}/features/${id}/`
    );
  }
}
function typedValue(
  value: {
    type: string;
    value: string;
  } | null,
): Value {
  if (!value) return null;
  if (value.type === "integer") return Number(value.value);
  if (value.type === "boolean") return value.value === "true";
  return value.value;
}
export async function snapshot(admin: Admin, scope: Scope): Promise<Snapshot> {
  if (admin.baseUrl !== scope.baseUrl) throw new Error("Scope URL mismatch");
  const features = await admin.list<Feature>(
      `projects/${scope.project}/features/`,
    ),
    feature = features.find((f) => f.name === scope.flag);
  if (!feature || feature.type !== "MULTIVARIATE")
    throw new Error("Multivariate flag not found");
  // Check the environment really belongs to this project before proposing any write.
  const env = await admin.get<{
    project: number;
  }>(`environments/${encodeURIComponent(scope.environmentKey)}/`);
  if (env.project !== scope.project)
    throw new Error("Environment/project mismatch");
  const state = await admin.get<FlagState>(
    admin.future(scope.environmentKey, feature.id),
  );
  let experiments: unknown[] = [],
    experimentsAvailable = true;
  try {
    experiments = (
      await admin.list<{
        feature:
          | number
          | {
              id: number;
            };
      }>(
        `environments/${encodeURIComponent(scope.environmentKey)}/experiments/`,
      )
    ).filter(
      (e) =>
        (typeof e.feature === "number" ? e.feature : e.feature.id) ===
        feature.id,
    );
  } catch (e) {
    if (e instanceof ApiError && [403, 404, 501].includes(e.status))
      experimentsAvailable = false;
    else throw e;
  }
  const active = (experiments as Array<{ id: number; status: string }>).filter(
    (e) => e.status !== "completed",
  );
  if (!scope.experiment && active.length > 1)
    throw new Error(
      "Multiple native experiment controls; select --experiment ID for a comparable baseline",
    );
  const experimentId = scope.experiment ?? active[0]?.id;
  let experimentContext: Snapshot["experimentContext"];
  if (experimentId) {
    const e = await admin.get<{
      id: number;
      feature: number | { id: number };
      status: string;
      experiment_rollout: NonNullable<Snapshot["experimentContext"]>["rollout"];
    }>(
      `environments/${encodeURIComponent(scope.environmentKey)}/experiments/${experimentId}/`,
    );
    if (
      (typeof e.feature === "number" ? e.feature : e.feature.id) !==
        feature.id ||
      !e.experiment_rollout ||
      e.status === "completed"
    )
      throw new Error(
        "Native experiment baseline does not match this active flag",
      );
    experimentContext = {
      id: e.id,
      status: e.status,
      rollout: e.experiment_rollout,
    };
  }
  const controlValue =
    experimentContext?.rollout.feature_state_value ??
    state.environment_default.value;
  const controlEnabled =
    experimentContext?.rollout.enabled ?? state.environment_default.enabled;
  const allocations = experimentContext
    ? experimentContext.rollout.multivariate_feature_state_values.map((v) => ({
        id: v.multivariate_feature_option,
        weight: v.percentage_allocation,
      }))
    : state.environment_default.variants;
  const control = typedValue(controlValue),
    weights = new Map(allocations.map((v) => [v.id, v.weight]));
  const variants: Variant[] = [
    {
      id: null,
      key: "$control",
      value: control,
      weight: 100 - allocations.reduce((a, v) => a + v.weight, 0),
    },
  ];
  for (const option of feature.multivariate_options) {
    const value =
      option.type === "int"
        ? option.integer_value
        : option.type === "bool"
          ? option.boolean_value
          : option.string_value;
    if (value === undefined) throw new Error("Unsupported variant value");
    variants.push({
      id: option.id,
      key: option.key || String(option.id),
      value,
      weight: weights.get(option.id) ?? 0,
    });
  }
  if (
    new Set(variants.map((v) => v.key)).size !== variants.length ||
    variants.some((v) => !Number.isFinite(v.weight) || v.weight < -0.0001)
  )
    throw new Error("Invalid variant allocations/keys");
  const fingerprint = digest({ scope, feature, state, experimentContext });
  return {
    scope,
    feature,
    state,
    variants,
    fingerprint,
    experiments,
    experimentsAvailable,
    experimentContext,
    controlEnabled,
  };
}
