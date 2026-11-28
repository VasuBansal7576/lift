import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { connection } from "../../fixer/flags.ts";
import {
  FlagsmithHttp,
  listResults,
} from "../../orchestrator/src/flagsmith/http.ts";
process.env.LIFT_S2_FLAGSMITH_BACKEND = "selfhost";
const cfg = connection(),
  root = "/Users/vasu/Desktop/lift-ops/proofs/s5";
let receipt: any;
const server = createServer(async (req, res) => {
  if (req.url === "/session" && req.method === "POST") {
    if (req.headers.origin !== "http://127.0.0.1:4204") {
      res.writeHead(403);
      res.end();
      return;
    }
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) {
        res.writeHead(413);
        res.end();
        return;
      }
    }
    const payload = JSON.parse(body);
    if (
      payload.transient !== true ||
      payload.traits.length !== 7 ||
      !payload.traits.every((t: any) => t.transient === true)
    ) {
      res.writeHead(400);
      res.end();
      return;
    }
    const upstream = await fetch(
      cfg.apiUrl.replace(/\/?$/, "/") + "identities/",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Environment-Key": cfg.environmentKey,
        },
        body,
        signal: AbortSignal.timeout(5000),
      },
    );
    const json = await upstream.json();
    const admin = new FlagsmithHttp({
      baseUrl: cfg.adminUrl,
      token: cfg.token,
    });
    const identities = await admin.get<unknown>(
      `/environments/${encodeURIComponent(cfg.environmentKey)}/identities/?search=${encodeURIComponent(payload.identifier)}`,
    );
    const persisted = listResults<any>(identities.data).filter(
      (x) => x.identifier === payload.identifier,
    ).length;
    receipt = {
      at: new Date().toISOString(),
      responseStatus: upstream.status,
      returnedFlags: json.flags?.length ?? 0,
      transientIdentity: payload.transient,
      transientTraits: payload.traits.length,
      traitNames: payload.traits.map((t: any) => t.trait_key),
      persistentMatches: persisted,
    };
    res.writeHead(upstream.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(json));
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="lift-passport-proxy" content="/session"><title>Lift-enabled reading page</title><style>body{font:18px/1.6 system-ui;margin:36px;max-width:900px;color:#172638;background:white}button{font:inherit;padding:12px}</style></head><body><main><h1>Lift-enabled reading page</h1><p>Prior to your purchase, commence a review of delivery options. Assistance is available in order to help you choose. Delivery takes approximately three days.</p><p>These are synthetic public reading instructions. No form entries or account data are present.</p></main></body></html>',
  );
});
await new Promise<void>((r) => server.listen(4204, "127.0.0.1", r));
const dir = mkdtempSync(join(tmpdir(), "lift-s5-session-")),
  extension = resolve("dist/passport");
const context = await chromium.launchPersistentContext(dir, {
  channel: "chromium",
  headless: true,
  args: [
    `--load-extension=${extension}`,
    `--disable-extensions-except=${extension}`,
  ],
  viewport: { width: 1200, height: 900 },
});
try {
  const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker")),
    id = new URL(worker.url()).host;
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/popup.html`);
  await page.getByRole("status").filter({ hasText: "Saved only" }).waitFor();
  for (const label of [
    "Plain-language reading aid",
    "Reading spacing and line focus",
    "Share transient preferences with Lift-enabled sites",
  ])
    await page.getByLabel(label, { exact: true }).check();
  await page
    .getByRole("button", { name: "Save on this device", exact: true })
    .click();
  await page.goto("http://127.0.0.1:4204/");
  for (let i = 0; i < 50 && !receipt; i++) await page.waitForTimeout(200);
  if (
    !receipt ||
    receipt.responseStatus !== 200 ||
    receipt.persistentMatches !== 0
  )
    throw new Error("Transient evaluation not verified");
  await page.screenshot({
    path: join(root, "passport-session.png"),
    fullPage: true,
  });
  writeFileSync(
    join(root, "passport-session.json"),
    JSON.stringify(receipt, null, 2),
  );
  console.log(JSON.stringify(receipt));
} finally {
  await context.close();
  rmSync(dir, { recursive: true, force: true });
  await new Promise<void>((r) => server.close(() => r()));
}
