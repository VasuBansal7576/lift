import { createServer } from "node:http";
import { NEEDS } from "../../runtime/l3-needs.js";
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  let data = {};
  try {
    data = JSON.parse(body || "{}");
  } catch {}
  const flags = [
    {
      feature: { name: "lift_l3_experiment" },
      enabled: true,
      feature_state_value: '{"adapt":true}',
    },
    ...NEEDS.map((n) => ({
      feature: { name: `lift_l3_${n}` },
      enabled:
        data.traits?.some(
          (t) => t.trait_key === `lift_state_${n}` && t.trait_value === true,
        ) || false,
    })),
  ];
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ flags, traits: data.traits || [] }));
}).listen(4181, "127.0.0.1");
