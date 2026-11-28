import { settings, admin } from "./l3-v2-admin.mjs";
import { readFileSync, writeFileSync } from "node:fs";
const s = settings(),
  request = admin(s),
  state = JSON.parse(readFileSync("data/l3-v2-state.json", "utf8"));
const path = `environments/${s.key}/experiments/${state.experiment.id}/results/`;
if (process.argv.includes("--refresh"))
  await request("POST", path + "refresh/");
const data = await request("GET", path);
const index = process.argv.indexOf("--output");
if (index >= 0)
  writeFileSync(process.argv[index + 1], JSON.stringify(data, null, 2));
console.log(
  JSON.stringify({
    experiment: state.experiment.id,
    results: data.results?.payload?.metrics?.map((metric) => ({
      metric: metric.metric,
      variants: metric.variants,
      inference: metric.inference,
    })),
  }),
);
