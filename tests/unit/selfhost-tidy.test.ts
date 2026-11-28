import { expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertTidyLocal, flagGroup, readTestLedger, tidyFlags } from "../../selfhost/src/tidy.ts";
import type { SelfhostEnv } from "../../selfhost/src/env.ts";
import type { LiftSelfhost } from "../../selfhost/src/client.ts";
const env = {apiUrl:"http://127.0.0.1:8000/api/v1/",adminApiUrl:"http://127.0.0.1:8000/api/v1/",eventsUrl:"http://127.0.0.1:8000/api/",cliApiUrl:"http://127.0.0.1:8000",environmentName:"Development"} as SelfhostEnv;
it("groups explicit lifecycle metadata without guessing from names", () => {
  expect(flagGroup("[lift:active] owner-managed")).toBe("active");
  expect(flagGroup("[lift:test] fixture")).toBe("test");
  expect(flagGroup("[lift:archived] completed run")).toBe("archived");
  expect(flagGroup("lift_edge_e2e_not_a_marker")).toBe("unclassified");
  expect(flagGroup("[lift:active] [lift:test]")).toBe("unclassified");
});
it("refuses every remote mutation endpoint, even in dry-run", () => {
  for (const key of ["apiUrl","adminApiUrl","eventsUrl","cliApiUrl"]) expect(()=>assertTidyLocal({...env,[key]:"https://api.flagsmith.com/api/v1/"})).toThrow();
});
it("extracts only explicit throwaway creation records from Lift ledgers", () => {
  const dir=mkdtempSync(join(tmpdir(),"tidy-"));
  try {
    const path=join(dir,"run.log");
    writeFileSync(path, 'Banner\n'+JSON.stringify({step:"stale-flag",action:"created",ok:true,dryRun:false,id:2,name:"arbitrary-name"})+'\n'+JSON.stringify({createdFlags:[{id:3,name:"lift_a11y_stale_protected"}]})+'\n');
    expect(readTestLedger(path)).toEqual([{id:2,name:"arbitrary-name"}]);
  } finally {rmSync(dir,{recursive:true});}
});
it("defaults to dry-run and requires id + name + current test marker; running experiments stay", async () => {
  const features=[{id:1,name:"test",description:"[lift:test]"},{id:2,name:"owner",description:"[lift:active]"},{id:3,name:"running",description:"[lift:test]"}];
  const lift={findFeature:vi.fn(async(name:string)=>features.find(f=>f.name===name)),listExperiments:vi.fn(async()=>[{id:1,feature:3,status:"running"}]),deleteFeatureById:vi.fn()} as unknown as LiftSelfhost;
  const records=[{id:1,name:"test"},{id:20,name:"owner"},{id:2,name:"owner"},{id:3,name:"running"}];
  expect((await tidyFlags(lift,env,records)).candidates).toEqual([{id:1,name:"test"}]);
  expect(lift.deleteFeatureById).not.toHaveBeenCalled();
  expect((await tidyFlags(lift,env,records,true)).deleted).toEqual([{id:1,name:"test"}]);
  expect(lift.deleteFeatureById).toHaveBeenCalledExactlyOnceWith(1);
});
