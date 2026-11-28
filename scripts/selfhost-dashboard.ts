import { asResultsEnvelope, chanceByArm } from "../selfhost/src/results.ts";
import { createLiftSelfhost } from "../selfhost/src/client.ts";
import { loadSelfhostEnv, publicEnvSummary } from "../selfhost/src/env.ts";
import { DASHBOARD_DIR } from "../selfhost/src/paths.ts";
import { serveDir } from "../selfhost/src/static-server.ts";
import { flagGroup } from "../selfhost/src/tidy.ts";

const portArg = process.argv.indexOf("--port");
const port = Number(portArg >= 0 ? process.argv[portArg + 1] : 4175);

async function flagsJson(): Promise<string> {
  const env = loadSelfhostEnv();
  const lift = createLiftSelfhost(env);
  const flags = await lift.listFlags();
  const experiments = [];
  for (const exp of (await lift.listExperiments()).sort((a,b)=>b.id-a.id).slice(0,10)) {
    let results = null;
    try { results = asResultsEnvelope(await lift.getExperimentResults(exp.id)); } catch { /* collecting */ }
    experiments.push({id:exp.id,name:exp.name,status:exp.status,chances:chanceByArm(results),results:results?.results?.payload?.metrics?.[0]?.variants ?? {}});
  }
  return JSON.stringify({
    ...publicEnvSummary(env),
    flags: flags.map(flag => ({...flag, group: flagGroup(flag.description)})),
    experiments,
  });
}

const server = await serveDir(DASHBOARD_DIR, port, {
  "/flags.json": flagsJson,
});
process.stdout.write(`Self-host dashboard ${server.url}\n`);
