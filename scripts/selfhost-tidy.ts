import { loadSelfhostEnv } from "../selfhost/src/env.ts";
import { createLiftSelfhost } from "../selfhost/src/client.ts";
import { assertTidyLocal, readTestLedger, tidyFlags } from "../selfhost/src/tidy.ts";
import { LAST_RUN_FILE } from "../selfhost/src/paths.ts";
import { RUN_LEDGER } from "../selfhost/src/run-ledger.ts";
import { existsSync } from "node:fs";

const argv = process.argv.slice(2);
if (argv.some(arg => !["--apply", "--dry-run", "--ledger"].includes(arg) && !argv.some((v,i)=>v === "--ledger" && argv[i+1] === arg))) throw Error("Usage: selfhost:tidy [--ledger file ...] [--apply] (dry-run by default)");
const paths = argv.flatMap((v, i) => v === "--ledger" ? [argv[i + 1]] : []);
if (paths.some(path => !path || path.startsWith("--"))) throw Error("--ledger requires a file");
if (!paths.length) for (const path of [RUN_LEDGER, LAST_RUN_FILE]) if (existsSync(path)) paths.push(path);
const env = loadSelfhostEnv();
assertTidyLocal(env);
const recorded = paths.flatMap(path => readTestLedger(path, env));
console.log(JSON.stringify(await tidyFlags(createLiftSelfhost(env), env, recorded, argv.includes("--apply") && !argv.includes("--dry-run")), null, 2));
