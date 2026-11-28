import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { SELFHOST_DIR } from "./paths.ts";
import { isLoopbackUrl } from "./safety.ts";
export const RUN_LEDGER = resolve(SELFHOST_DIR, "run-ledger.jsonl");
export function recordLocalFlag(record: {id:number;name:string;purpose:"active"|"throwaway-test";apiOrigin:string;projectId:string}) {
  if (!isLoopbackUrl(record.apiOrigin) || !Number.isSafeInteger(record.id) || record.id <= 0 || !record.name || !record.projectId) return;
  mkdirSync(dirname(RUN_LEDGER), {recursive:true});
  appendFileSync(RUN_LEDGER, JSON.stringify({...record, at:new Date().toISOString()})+"\n", {mode:0o600});
}
