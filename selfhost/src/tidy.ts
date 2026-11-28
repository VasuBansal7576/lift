import { readFileSync } from "node:fs";
import type { SelfhostEnv } from "./env.ts";
import type { LiftSelfhost } from "./client.ts";
import { isLoopbackUrl } from "./safety.ts";

/** Deliberate description markers. Unknown legacy flags are never called active. */
export function flagGroup(description = ""): "active" | "test" | "archived" | "unclassified" {
  const markers = ["active", "test", "archived"].filter(group => description.includes(`[lift:${group}]`));
  if (markers.length !== 1) return "unclassified";
  if (description.includes("[lift:test]")) return "test";
  if (description.includes("[lift:archived]")) return "archived";
  if (description.includes("[lift:active]")) return "active";
  return "unclassified";
}

export interface TidyRecord { id: number; name: string }
/** Read Lift JSON/JSONL run ledgers. Only explicit stale-test creation events or
 * createdFlags with purpose=throwaway-test qualify; names are never evidence. */
export function readTestLedger(path: string, scope?: Pick<SelfhostEnv,"apiUrl"|"projectId">): TidyRecord[] {
  const source = readFileSync(path, "utf8");
  let docs: unknown[];
  try { docs = [JSON.parse(source)]; }
  catch { docs = source.split("\n").filter(line => line.trim().startsWith("{")).map(line => JSON.parse(line)); }
  const found = new Map<number, TidyRecord>();
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    if (scope && value.apiOrigin && (value.apiOrigin !== new URL(scope.apiUrl).origin || String(value.projectId) !== scope.projectId)) return;
    if ((value.ok === true && value.reused !== true && value.dryRun === false &&
        value.step === "stale-flag" && value.action === "created") || value.purpose === "throwaway-test") {
      if (Number.isSafeInteger(value.id) && value.id > 0 && typeof value.name === "string" && value.name)
        found.set(value.id, { id: value.id, name: value.name });
    }
    for (const child of Object.values(value)) if (child && typeof child === "object") visit(child);
  };
  docs.forEach(visit);
  return [...found.values()];
}

export function assertTidyLocal(env: SelfhostEnv) {
  for (const raw of [env.apiUrl, env.adminApiUrl, env.cliApiUrl, env.eventsUrl]) {
    const url = new URL(raw);
    if (!isLoopbackUrl(raw) || url.username || url.password || !["http:", "https:"].includes(url.protocol))
      throw Error("selfhost:tidy refuses non-loopback or credential-bearing URLs; no remote override");
    if (url.origin !== new URL(env.adminApiUrl).origin) throw Error("selfhost:tidy requires one local origin");
  }
  if (/prod/i.test(env.environmentName)) throw Error("selfhost:tidy refuses production environments");
}

export async function tidyFlags(lift: LiftSelfhost, env: SelfhostEnv, recorded: TidyRecord[], apply = false) {
  assertTidyLocal(env);
  const candidates: TidyRecord[] = [], skipped: { name: string; reason: string }[] = [];
  const seen = new Set<number>();
  for (const rec of recorded) {
    if (!Number.isSafeInteger(rec.id) || rec.id <= 0 || !rec.name || seen.has(rec.id)) continue;
    seen.add(rec.id);
    const feature = await lift.findFeature(rec.name);
    if (!feature || feature.id !== rec.id || feature.name !== rec.name) { skipped.push({name:rec.name,reason:"missing or id/name mismatch"}); continue; }
    // A ledger is necessary but not sufficient: current metadata must still say test.
    if (flagGroup(feature.description) !== "test") { skipped.push({name:rec.name,reason:"not marked [lift:test]"}); continue; }
    const running = (await lift.listExperiments()).some(e => /running/i.test(e.status) && (typeof e.feature === "number" ? e.feature : e.feature?.id) === rec.id);
    if (running) { skipped.push({name:rec.name,reason:"running experiment"}); continue; }
    candidates.push(rec);
  }
  const deleted: TidyRecord[] = [];
  if (apply) for (const rec of candidates) {
    // Re-read both identity and metadata immediately before deletion.
    const current = await lift.findFeature(rec.name);
    if (!current || current.id !== rec.id || current.name !== rec.name || flagGroup(current.description) !== "test") throw Error("Tidy target changed; stopped");
    if ((await lift.listExperiments()).some(e => /running/i.test(e.status) && (typeof e.feature === "number" ? e.feature : e.feature?.id) === rec.id)) throw Error("Experiment started; tidy stopped");
    await lift.deleteFeatureById(rec.id);
    deleted.push(rec);
  }
  return { dryRun: !apply, candidates, deleted, skipped };
}
