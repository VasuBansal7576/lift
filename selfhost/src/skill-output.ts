import { printJson as printRedacted } from "./redact.ts";

/**
 * Output for the skill-facing scripts. Compact by default: null, undefined, "",
 * empty arrays and empty objects are dropped; arrays longer than KEEP_ITEMS become
 * {count, first}. Booleans and numbers are never dropped, so ok/dryRun/rejected
 * and ids always survive. `--verbose` on the command line prints the full object.
 * Redaction still runs on whatever is printed.
 */
const KEEP_ITEMS = 3;
const VERBOSE = process.argv.includes("--verbose");

export function compactForAgent(value: unknown): unknown {
  if (value === null || value === undefined || value === "") return undefined;
  if (Array.isArray(value)) {
    if (value.length > KEEP_ITEMS) {
      return { count: value.length, first: value.slice(0, KEEP_ITEMS).map(compactForAgent).filter((v) => v !== undefined) };
    }
    const kept = value.map(compactForAgent).filter((v) => v !== undefined);
    return kept.length ? kept : undefined;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const next = compactForAgent(nested);
      if (next !== undefined) out[key] = next;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value;
}

export function printJson(value: unknown): void {
  if (VERBOSE) {
    printRedacted(value);
    return;
  }
  const next = compactForAgent(value);
  printRedacted(next === undefined ? {} : next);
}
