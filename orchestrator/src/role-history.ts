import type { AgentName, GenerationRecord, OrchEvent } from "./types.ts";
type RoleStatus = Pick<OrchEvent,"kind"|"message"> & { source: "event" | "checkpoint" };

/** Legacy resumed runs sometimes kept only the resume's events. Their measured
 * generation records remain useful evidence; never fill a role with guessed work. */
export function roleHistory(events: readonly OrchEvent[], generations: readonly GenerationRecord[] = []) {
  const roles: Partial<Record<AgentName,RoleStatus>> = {};
  for (const event of events) roles[event.agent] = {kind:event.kind,message:event.message,source:"event"};
  const fallback = (role:AgentName, generation:GenerationRecord, message:string) => {
    if (!roles[role]) roles[role] = {kind:"info",message:`Checkpoint g${generation.generation}: ${message}`,source:"checkpoint"};
  };
  for (const g of [...generations].reverse()) {
    if (g.scan?.axe) fallback("scanner",g,`${g.scan.axe.violationCount} baseline axe findings recorded`);
    if (g.candidates?.length) fallback("mutator",g,`${g.candidates.length} candidates recorded (${[...new Set(g.candidates.map(c=>c.kind))].join(", ")})`);
    if (g.gated?.length) fallback("gatekeeper",g,`${g.gated.filter(r=>r.passed).length} passed; ${g.gated.filter(r=>!r.passed).length} rejected`);
    if (g.flag) fallback("flag",g,`${g.flag.flagName} · flag #${g.flag.flagId} · experiment #${g.flag.experimentId}${g.flag.dryRun ? " · dry-run" : ""}`);
    if (g.visits?.length) fallback("traffic",g,`${g.visits.length} SIMULATED visits recorded`);
  }
  return roles;
}
