import { expect, it } from "vitest";
import { EventLog } from "../../orchestrator/src/log.ts";
import type { OrchEvent } from "../../orchestrator/src/types.ts";
import type { GenerationRecord } from "../../orchestrator/src/types.ts";
import { roleHistory } from "../../orchestrator/src/role-history.ts";

it("restores recorded roles on resume and continues the sequence without replaying writes", () => {
  const history: OrchEvent[] = ["scanner", "mutator", "gatekeeper", "flag", "traffic"].map((agent, i) => ({
    agent: agent as OrchEvent["agent"], kind: "done", message: `recorded ${agent}`, seq: i + 1, ts: "2026-11-28T12:00:00Z",
  }));
  const log = new EventLog(false, history);
  expect(log.livePayload().events).toEqual(history);
  const next = log.emit("analyst", "info", "New recorded result");
  expect(next.seq).toBe(6);
  expect(history).toHaveLength(5);
  // A stale snapshot must never mask the current log.
  log.snapshot = { events: [], phase: "idle" };
  expect(log.livePayload().events).toHaveLength(6);
});

it("recovers legacy summaries only from recorded generation data, preserving real events", () => {
  const generation = {generation:3,scan:{axe:{violationCount:2}},candidates:[{kind:"template"}],gated:[{passed:true},{passed:false}],flag:{flagName:"recorded",flagId:9,experimentId:11,dryRun:false},visits:[{}]} as GenerationRecord;
  const roles=roleHistory([], [generation]);
  expect(roles.scanner?.message).toBe("Checkpoint g3: 2 baseline axe findings recorded");
  expect(roles.mutator?.message).toContain("1 candidates recorded (template)");
  expect(roles.gatekeeper?.message).toContain("1 passed; 1 rejected");
  expect(roles.flag?.message).toContain("flag #9 · experiment #11");
  expect(roles.traffic?.message).toContain("1 SIMULATED visits recorded");
  expect(roleHistory([],[])).toEqual({});
  expect(roleHistory([{agent:"scanner",kind:"error",message:"Actual scan error",ts:"",seq:1}], [generation]).scanner?.message).toBe("Actual scan error");
});
