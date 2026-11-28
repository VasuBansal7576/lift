import {
  FlagsmithHttp,
  FlagsmithHttpError,
  listResults,
} from "../orchestrator/src/flagsmith/http.ts";
import {
  pickEnvDefaultFeatureState,
  optionIdOf,
} from "../orchestrator/src/agents/rollout.ts";
import { loadSecrets } from "./config.ts";
import { digest } from "./writer.ts";
export interface FlagConnection {
  apiUrl: string;
  adminUrl: string;
  environmentKey: string;
  projectId: string;
  token: string;
}
export function connection(): FlagConnection {
  loadSecrets();
  const e = process.env;
  const cloud =
    e.LIFT_S2_FLAGSMITH_BACKEND !== "selfhost" &&
    !!(e.FLAGSMITH_ADMIN_API_TOKEN && e.FLAGSMITH_ENVIRONMENT_KEY);
  const get = (key: string) => e[(cloud ? "" : "LIFT_SELFHOST_") + key] || "";
  const c = {
    apiUrl: get("FLAGSMITH_API_URL") || "http://127.0.0.1:8000/api/v1/",
    adminUrl:
      get("FLAGSMITH_ADMIN_API_URL") ||
      get("FLAGSMITH_API_URL") ||
      "http://127.0.0.1:8000/api/v1/",
    environmentKey: get("FLAGSMITH_ENVIRONMENT_KEY"),
    projectId: get("FLAGSMITH_PROJECT_ID"),
    token: get("FLAGSMITH_ADMIN_API_TOKEN") || get("FLAGSMITH_API_KEY"),
  };
  if (!c.token || !c.projectId || !c.environmentKey)
    throw new Error(
      "Flagsmith admin token, project and client environment key are required in lift.env (cloud or LIFT_SELFHOST_ prefixed)",
    );
  return c;
}
interface State {
  id: number;
  identity?: unknown;
  feature_segment?: unknown;
  enabled?: boolean;
  feature_state_value?: unknown;
  multivariate_feature_state_values?: {
    id?: number;
    multivariate_feature_option: number | { id: number };
    percentage_allocation: number;
  }[];
}
export class OwnerFlag {
  readonly name: string;
  private featureId?: number;
  private optionId?: number;
  constructor(
    readonly url: string,
    readonly specId: string,
    private c = connection(),
    private http = new FlagsmithHttp({
      baseUrl: c.adminUrl,
      token: c.token,
      fetch: (url, init) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(10000) }),
    }),
  ) {
    this.name = "lift_s2_" + digest({ url, specId }).slice(0, 20);
  }
  get publicConfig() {
    return {
      apiUrl: this.c.apiUrl,
      environmentKey: this.c.environmentKey,
      flagName: this.name,
    };
  }
  private async state(): Promise<State> {
    const r = await this.http.get<unknown>(
      `/environments/${encodeURIComponent(this.c.environmentKey)}/featurestates/?feature=${this.featureId}`,
    );
    return pickEnvDefaultFeatureState(listResults<State>(r.data));
  }
  async ensure() {
    const path = `/projects/${this.c.projectId}/features/`;
    const list = await this.http.get<unknown>(path + `?search=${this.name}`);
    let feature = listResults<{
      id: number;
      name: string;
      description?: string;
    }>(list.data).find((f) => f.name === this.name);
    const marker = "Lift S2 owner-managed " + this.specId;
    if (!feature)
      feature = (
        await this.http.post<{ id: number; name: string; description: string }>(
          path,
          {
            name: this.name,
            description: marker,
            type: "MULTIVARIATE",
            default_enabled: true,
            initial_value: "control",
            multivariate_options: [
              {
                type: "unicode",
                string_value: this.specId,
                key: this.specId,
                default_percentage_allocation: 0,
              },
            ],
          },
        )
      ).data;
    if (feature.description !== marker)
      throw new Error("Refusing to manage a foreign flag");
    this.featureId = feature.id;
    const options = await this.http.get<unknown>(
      `${path}${feature.id}/mv-options/`,
    );
    const option = listResults<{ id: number; string_value: string }>(
      options.data,
    ).find((o) => o.string_value === this.specId);
    if (!option) throw new Error("Dedicated flag has no matching spec option");
    this.optionId = option.id;
    // Do not reset an existing rollout when the owner server restarts.
    return this.read();
  }
  async read() {
    if (!this.featureId) throw new Error("Flag not initialised");
    const state = await this.state();
    const rows = state.multivariate_feature_state_values || [];
    return {
      flag: this.name,
      rollout:
        state.enabled === false
          ? 0
          : rows.find((r) => optionIdOf(r) === this.optionId)
              ?.percentage_allocation || 0,
    };
  }
  async rollout(percentage: number) {
    if (!this.featureId || !this.optionId)
      throw new Error("Flag not initialised");
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100)
      throw new Error("Invalid rollout");
    const state = await this.state();
    if (state.identity != null || state.feature_segment != null)
      throw new Error("Not environment default");
    const rows = state.multivariate_feature_state_values || [];
    if (!rows.some((r) => optionIdOf(r) === this.optionId))
      throw new Error("Missing environment option row");
    const future = new FlagsmithHttp({
      baseUrl: this.c.adminUrl.replace(/\/v1\/?$/, "/__future__"),
      token: this.c.token,
      fetch: (url, init) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(10000) }),
    });
    try {
      // Existing FlagsmithAdmin's future-feature contract handles both v1 and v2 environments.
      await future.patch(
        `/environments/${encodeURIComponent(this.c.environmentKey)}/features/${this.featureId}/`,
        {
          environment_default: {
            enabled: true,
            value: { type: "string", value: "control" },
            variants: [{ id: this.optionId, weight: percentage }],
          },
        },
      );
    } catch (error) {
      if (
        !(error instanceof FlagsmithHttpError) ||
        ![404, 405].includes(error.status)
      )
        throw error;
      await this.http.patch(`/features/featurestates/${state.id}/`, {
        enabled: true,
        feature_state_value: "control",
        multivariate_feature_state_values: rows.map((r) => ({
          id: r.id,
          multivariate_feature_option: optionIdOf(r),
          percentage_allocation:
            optionIdOf(r) === this.optionId ? percentage : 0,
        })),
      });
    }
    const verified = await this.read();
    if (Math.abs(verified.rollout - percentage) > 0.01)
      throw new Error("Flagsmith rollout read-back mismatch");
    return verified;
  }
}
