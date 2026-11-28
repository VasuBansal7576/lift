import { config as dotenv } from "dotenv";
import { homedir } from "node:os";
import { resolve } from "node:path";
export function settings({ selfhost } = {}) {
  dotenv({
    path: resolve(homedir(), ".config/lift/lift.env"),
    override: true,
    quiet: true,
  });
  if (selfhost === undefined)
    selfhost =
      process.argv.includes("--selfhost") ||
      !process.env.FLAGSMITH_ENVIRONMENT_KEY ||
      !process.env.FLAGSMITH_ADMIN_API_TOKEN;
  const prefix = selfhost ? "LIFT_SELFHOST_" : "";
  const get = (k) => process.env[prefix + k] || "";
  return {
    apiUrl: get("FLAGSMITH_API_URL"),
    adminUrl: get("FLAGSMITH_ADMIN_API_URL") || get("FLAGSMITH_API_URL"),
    key: get("FLAGSMITH_ENVIRONMENT_KEY"),
    token: get("FLAGSMITH_ADMIN_API_TOKEN"),
    project: get("FLAGSMITH_PROJECT_ID"),
    environment: get("FLAGSMITH_ENVIRONMENT_ID"),
    eventsUrl:
      get("FLAGSMITH_EVENTS_URL") ||
      (selfhost
        ? "http://127.0.0.1:8000/api/"
        : "https://events.api.flagsmith.com/"),
    dashboard:
      get("FLAGSMITH_DASHBOARD_URL") ||
      (selfhost ? "http://127.0.0.1:8000" : "https://app.flagsmith.com"),
    selfhost,
  };
}
export const rows = (p) => (Array.isArray(p) ? p : p?.results || []);
export function admin(s) {
  return async (method, path, body) => {
    if (!s.token || !s.project || !s.key)
      throw new Error(
        "Flagsmith credentials missing; wait for shared setup or use --selfhost",
      );
    const url =
      path.startsWith("https://") || path.startsWith("http://")
        ? path
        : s.adminUrl.replace(/\/$/, "") + "/" + path.replace(/^\//, "");
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Api-Key ${s.token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const error = new Error(
        `${method} Flagsmith ${new URL(url).pathname} failed (${res.status})`,
      );
      error.status = res.status;
      throw error;
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
}
