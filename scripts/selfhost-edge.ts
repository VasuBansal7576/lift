/** Local Worker starter: shared self-hosted Flagsmith + configurable origin/spec. No deployment. */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { createLiftSelfhost } from "../selfhost/src/client.ts";
import { loadSelfhostEnv } from "../selfhost/src/env.ts";
import { AdminHttp } from "../selfhost/src/http.ts";
import { compareAxeGate } from "../selfhost/src/axe-gate.ts";
import { guardApply, mutationContext } from "../selfhost/src/skill-ops.ts";
import { parseArgs, flagString, flagBool } from "../selfhost/src/args.ts";
import { waitHttpOk } from "../selfhost/src/docker.ts";
import { REPO_ROOT } from "../selfhost/src/paths.ts";
import { validateSpecFile, putSpecToLocalKv } from "../edge/put-spec.ts";
import { printJson } from "../selfhost/src/redact.ts";
import { recordLocalFlag } from "../selfhost/src/run-ledger.ts";

export type EdgeStarterConfig = { flagName: string; specFile: string; specId: string; origin: string; originPort?: number; workerPort: number; gatePath: string; treatmentPercent: number; evalTimeoutMs: number; lifecycle?: "active" | "test" };

export async function startSelfhostEdge(config: EdgeStarterConfig, apply = false) {
  const env = loadSelfhostEnv();
  const lift = createLiftSelfhost(env);
  const guard = guardApply(mutationContext({apply:true},env));
  if (!guard.ok) throw new Error(String(guard.reason));
  const valid = validateSpecFile(resolve(REPO_ROOT,config.specFile));
  if (!valid.ok) throw new Error(valid.error);
  if (valid.spec.id !== config.specId) throw new Error("spec id does not match config");
  if (!Number.isFinite(config.treatmentPercent) || config.treatmentPercent < 0 || config.treatmentPercent > 100) throw new Error("treatmentPercent must be 0..100");
  const admin = new AdminHttp(env.adminApiUrl,env.adminToken);
  let feature = await lift.findFeature(config.flagName);
  if (!feature) {
    feature = await admin.post(`/projects/${env.projectId}/features/`, {
    name:config.flagName,default_enabled:true,initial_value:"control",type:"MULTIVARIATE",
    description:`[lift:${config.lifecycle ?? "active"}] Local Lift edge starter; axe-gated before allocation`,
    multivariate_options:[{type:"unicode",string_value:config.specId,key:"treatment",default_percentage_allocation:0}],
  });
    recordLocalFlag({id:feature!.id,name:feature!.name,purpose:config.lifecycle === "test" ? "throwaway-test" : "active",apiOrigin:new URL(env.apiUrl).origin,projectId:env.projectId});
  }
  let options = await lift.listMvOptions(feature!.id);
  const unkeyed = options.find(o => o.string_value === config.specId && !o.key);
  if (unkeyed) {
    await admin.put(`/projects/${env.projectId}/features/${feature!.id}/mv-options/${unkeyed.id}/`,{...unkeyed,key:"treatment",feature:feature!.id});
    options = await lift.listMvOptions(feature!.id);
  }
  if (!options.some(o => o.key === "treatment" && o.string_value === config.specId)) throw new Error("existing edge flag uses a different spec; refusing reuse");
  // Gate only while the environment is at control. Never change a running experiment.
  const experiments = await lift.listExperiments();
  if (experiments.some(e => /running/i.test(e.status) && (typeof e.feature === "number" ? e.feature : e.feature?.id) === feature!.id)) throw new Error("edge feature has a running experiment");
  await lift.setTreatmentWeight(config.flagName,0);
  const put = putSpecToLocalKv(config.specId, valid.path);
  if (put.status !== 0) throw new Error("local spec KV seed failed");
  const children: ChildProcess[] = [];
  const start = (args: string[], extraEnv = {}) => {
    const child = spawn(process.execPath,args,{cwd:REPO_ROOT,env:{...process.env,...extraEnv},stdio:["ignore","pipe","pipe"],detached:true});
    children.push(child);
    child.stdout?.on("data",()=>{}); child.stderr?.on("data",()=>{});
    return child;
  };
  const close = async () => {
    for (const child of children) { if (!child.pid) continue; try {process.kill(-child.pid,"SIGTERM");} catch {child.kill("SIGTERM");} }
  };
  try {
    if (config.originPort) {
      start(["node_modules/tsx/dist/cli.mjs","scripts/serve-site.ts","--port",String(config.originPort),"--edge-origin"]);
      await waitHttpOk(`${config.origin}/checkout/`,15_000);
    }
    start(["node_modules/wrangler/bin/wrangler.js","dev","--config","edge/wrangler.toml","--port",String(config.workerPort),"--persist-to","edge/.wrangler/state","--var",`ORIGIN:${config.origin}`,"--var",`FLAGSMITH_API_URL:${env.apiUrl}`,"--var",`FLAGSMITH_ENVIRONMENT_KEY:${env.environmentKey}`,"--var",`FLAGSMITH_FLAG_NAME:${config.flagName}`,"--var",`FLAGSMITH_EVAL_TIMEOUT_MS:${config.evalTimeoutMs}`],{WRANGLER_SEND_METRICS:"false"});
    const origin = `http://127.0.0.1:${config.workerPort}`;
    await waitHttpOk(`${origin}${config.gatePath}`,30_000);
    if (apply) {
      const identity = `lift-edge-gate-${randomUUID()}`;
      await lift.setIdentityOverride(identity,config.flagName,"treatment");
      const browser = await chromium.launch();
      try {
        const scan = async (treatment: boolean) => {
          const context = await browser.newContext();
          try {
            if (treatment) await context.addCookies([{name:"lift_vid",value:identity,url:origin}]);
            const page = await context.newPage();
            await page.goto(`${origin}${config.gatePath}`);
            await page.waitForFunction(() => document.documentElement.dataset.liftEdge === "injected");
            if (treatment) await page.waitForFunction(() => document.documentElement.dataset.liftApplied === "1");
            return (await new AxeBuilder({page}).include("body").analyze()).violations.map(v=>({id:v.id,nodes:v.nodes.length,impact:v.impact}));
          } finally { await context.close(); }
        };
        const control = await scan(false), treatment = await scan(true);
        const gate = compareAxeGate(control,treatment);
        printJson({step:"edge-axe-gate",...gate,control,treatment});
        if (!gate.ok || gate.rejected) throw new Error(gate.reason);
        await lift.setTreatmentWeight(config.flagName,config.treatmentPercent);
      } finally {
        await browser.close();
        await lift.clearIdentityOverride(identity,config.flagName);
      }
    }
    return {origin,close};
  } catch (error) { await close(); throw error; }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const {flags}=parseArgs(process.argv.slice(2));
  try {
    const config = JSON.parse(readFileSync(resolve(flagString(flags,"config","selfhost/edge.example.json")),"utf8")) as EdgeStarterConfig;
    const stack = await startSelfhostEdge(config,flagBool(flags,"apply"));
    printJson({ok:true,origin:stack.origin,flag:config.flagName,treatmentPercent:flagBool(flags,"apply")?config.treatmentPercent:0});
    for (const sig of ["SIGINT","SIGTERM"] as const) process.once(sig,()=>{void stack.close().then(()=>process.exit(0));});
  } catch(error) { printJson({ok:false,reason:error instanceof Error?error.message:String(error)}); process.exit(1); }
}
