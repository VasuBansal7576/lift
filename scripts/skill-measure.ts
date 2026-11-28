/** Meter an actual coding-agent job. Provider usage is required; never estimate a full run. */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs, flagString } from "../selfhost/src/args.ts";
import { REPO_ROOT } from "../selfhost/src/paths.ts";
import { printJson, redactSecrets } from "../selfhost/src/redact.ts";

const {flags}=parseArgs(process.argv.slice(2));
const outDir=resolve(flagString(flags,"out","artifacts/skill-measure"));
mkdirSync(outDir,{recursive:true});
const flagName=`lift_a11y_meter_${Date.now()}`;
const prompt=`Use skills/flagsmith-a11y-experiment/SKILL.md in this Lift repo to complete one whole job. First read that skill. Run its default dry-run, then run its --apply --start workflow against the existing local self-hosted Flagsmith with unique --flag ${flagName}. This is an explicitly authorized local recording/measurement demonstration with SIMULATED conversions: run the apply command with LIFT_RECORD_HARNESS=1 and a real tty:true terminal, and in this demonstration only, type APPROVE <the actual experiment id> at its TTY prompt after reading the printed win probability. State clearly that approval was typed by the measurement harness and is not evidence of human judgment. Wait for completion and stale flag cleanup; report the experiment id, winner, and deleted flag. Never print private credentials or read the env file. Scripts read credentials internally. Do not edit source, install dependencies, start other agents, deploy, commit, or call selfhost:down. If any step fails, report the exact failure and stop. Keep tool output compact. A dry-run exit 3 is the expected waiting state.`;
writeFileSync(resolve(outDir,"prompt.txt"),prompt+"\n");
const child=spawn("codex",["exec","--json","--sandbox","danger-full-access","-"],{cwd:REPO_ROOT,stdio:["pipe","pipe","pipe"]});
child.stdin.end(prompt);
let stdout="", stderr="";
child.stdout.on("data",c=>{stdout+=c.toString();});
child.stderr.on("data",c=>{stderr+=c.toString();});
const code=await new Promise<number>(done=>{child.once("error",()=>done(127));child.once("close",c=>done(c??1));});
const events=stdout.split("\n").filter(Boolean).flatMap(line=>{try{return [JSON.parse(line)]}catch{return []}});
const usage=events.filter(e=>e.type==="turn.completed").map(e=>e.usage);
writeFileSync(resolve(outDir,"agent.jsonl"),redactSecrets(stdout),{mode:0o600});
writeFileSync(resolve(outDir,"stderr.log"),redactSecrets(stderr),{mode:0o600});
let ledger: Record<string,any>={};
try {ledger=JSON.parse(readFileSync(resolve(REPO_ROOT,"skills/flagsmith-a11y-experiment/last-run.json"),"utf8"));} catch { /* incomplete jobs have no ledger */ }
const completed=ledger.ok===true && ledger.flagName===flagName && ledger.steps?.some((s: {step:string;ok?:boolean})=>s.step==="rollout"&&s.ok===true) && ledger.steps?.some((s: {step:string;deleted?:string[]})=>s.step==="cleanup"&&s.deleted?.length);
const summary={ok:code===0&&usage.length>0&&Boolean(completed),completed:Boolean(completed),code,method:"Codex exec JSON turn.completed.usage (provider-reported, complete agent job including tool results)",flagName,usage,final:events.filter(e=>e.type==="item.completed"&&e.item?.type==="agent_message").map(e=>e.item.text),output:outDir};
writeFileSync(resolve(outDir,"usage.json"),JSON.stringify(summary,null,2)+"\n");
printJson(summary);
process.exit(summary.ok?0:1);
