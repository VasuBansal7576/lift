import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { loadConfig, loadSecrets } from "../../fixer/config.ts";
import { evaluateUrl } from "../../fixer/evaluate.ts";
import { prepareNative } from "../../fixer/native.ts";
import { captureReading } from "../../fixer/hear.ts";
import { OwnerFlag, connection } from "../../fixer/flags.ts";
import { nativeWorkerHarness } from "./worker-harness.ts";
const base = "/Users/vasu/Desktop/lift-ops/proofs/s11/native-proof",
  footage = "/Users/vasu/Desktop/lift-ops/proofs/s11/footage";
mkdirSync(base, { recursive: true });
mkdirSync(footage, { recursive: true });
loadSecrets();
process.env.LIFT_S2_FLAGSMITH_BACKEND = "selfhost";
const backend = connection();
if (
  ![backend.apiUrl, backend.adminUrl].every((url) =>
    ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname),
  ) ||
  backend.environmentKey.startsWith("ser.")
)
  throw new Error(
    "Native proof requires a loopback self-hosted backend and public client environment key",
  );
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lift native sample</title><style>body{font:22px/1.5 system-ui;max-width:850px;margin:50px auto;background:#fff;color:#172638;padding:24px}input{height:48px;width:320px;font:inherit}button{height:48px;width:180px;font:inherit}</style></head><body><noscript><p>JavaScript is disabled · LOCAL SYNTHETIC SAMPLE · no public traffic</p></noscript><main><h1>Receive project updates</h1><p id="notice" style="color:#aaa;background:#fff">We send occasional updates. No form is submitted in this demo.</p><p>Email address</p><input id="email"><p>Continue to details</p><button id="continue"></button><h2>Details</h2><p>This is an owned, read-only accessibility sample.</p></main></body></html>';
const server = createServer((req, res) => {
  if (req.url === "/robots.txt") return res.end("User-agent: *\nAllow: /");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(html);
});
await new Promise<void>((ok, fail) => {
  server.once("error", fail);
  server.listen(4324, "127.0.0.1", ok);
});
let harness: Awaited<ReturnType<typeof nativeWorkerHarness>> | undefined,
  flag: OwnerFlag | undefined,
  browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let undoVerified = false;
try {
  const c = loadConfig();
  c.allowLocal = true;
  c.gemini.enabled = false;
  c.vision.local.enabled = false;
  c.ocr.enabled = false;
  c.fingerprints.path = join(base, "library.json");
  const r = await evaluateUrl(
    "http://127.0.0.1:4324/",
    c,
    join(base, "scan"),
    undefined,
    { record: false },
  );
  if (!r.gate.passed) throw new Error("Synthetic sample cold gate blocked");
  // A fresh owned feature cannot collide with any other stream or public installation.
  r.spec = {
    ...r.spec,
    id: "s11-native-proof-" + randomBytes(6).toString("hex"),
  };
  const proof = await prepareNative(r, c, base);
  if (!proof.bundle.gate?.passed) throw new Error("Native gate blocked");
  flag = new OwnerFlag(r.finalUrl, r.spec.id, backend);
  await flag.ensure();
  await flag.rollout(0);
  const publicConfig = flag.publicConfig;
  harness = await nativeWorkerHarness({
    html,
    bundle: proof.bundle,
    spec: r.spec,
    realFlags: publicConfig,
  });
  const control = await harness.fetch();
  const visitorCookie = control.headers.get("set-cookie")?.split(";")[0] || "";
  if ((await control.text()).includes('aria-label="Email address"'))
    throw new Error("Control unexpectedly repaired");
  await flag.rollout(100);
  let ready = false;
  for (let i = 0; i < 20; i++) {
    const response = await harness.fetch("/", { Cookie: visitorCookie });
    if (response.headers.get("x-lift-native") === "declarative") {
      await response.text();
      ready = true;
      break;
    }
    await response.text();
    await new Promise((ok) => setTimeout(ok, 500));
  }
  if (!ready)
    throw new Error(
      "Real self-hosted Flagsmith did not deliver the native assignment",
    );
  const samples: number[] = [];
  for (let i = 0; i < 20; i++) {
    const start = performance.now(),
      response = await harness.fetch("/", { Cookie: visitorCookie }),
      body = await response.text();
    if (
      response.headers.get("x-lift-native") !== "declarative" ||
      !body.includes('aria-label="Email address"') ||
      body.includes("/__lift/")
    )
      throw new Error(
        "Native response unavailable or client runtime unexpectedly injected",
      );
    samples.push(performance.now() - start);
  }
  browser = await chromium.launch();
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 2,
    recordVideo: { dir: footage, size: { width: 1920, height: 1080 } },
  });
  const page = await context.newPage();
  await page.goto(r.finalUrl);
  const before = await captureReading(page);
  await page.screenshot({
    path: join(footage, "native-original-js-disabled.png"),
  });
  await page.waitForTimeout(2000);
  const start = performance.now();
  await page.goto(await harness.url);
  const firstFixMs = performance.now() - start;
  await page.getByRole("textbox", { name: "Email address" }).waitFor();
  const after = await captureReading(page);
  await page.screenshot({
    path: join(footage, "native-fixed-js-disabled.png"),
  });
  await page.waitForTimeout(2000);
  await page.close();
  const video = await page.video()!.path();
  await context.close();
  renameSync(video, join(footage, "native-real-selfhost-js-disabled.webm"));
  await flag.rollout(0);
  for (let i = 0; i < 20; i++) {
    const undone = await harness.fetch("/", { Cookie: visitorCookie }),
      body = await undone.text();
    if (
      undone.headers.get("x-lift-native") === "control" &&
      !body.includes('aria-label="Email address"')
    ) {
      undoVerified = true;
      break;
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }
  if (!undoVerified)
    throw new Error(
      "Public assignment did not confirm Undo; owned feature remains under cleanup",
    );
  const sorted = [...samples].sort((a, b) => a - b),
    median = (sorted[9] + sorted[10]) / 2,
    p90 = sorted[17];
  const evidence = {
    scope:
      "LOCAL SYNTHETIC SAMPLE; real self-hosted Flagsmith; actual workerd HTMLRewriter; warm native response delivery is not a new-site scan/gate",
    coldGatedPreviewMs: r.timing!.totalMs,
    nativePreparationMs: proof.metrics.totalMs,
    warmNativeResponseMedianMs: median,
    warmNativeResponseP90Ms: p90,
    warmResponseSpeedupVsColdAuthoring: r.timing!.totalMs / median,
    jsDisabledBrowserNavigationMs: firstFixMs,
    requestSamplesMs: samples,
    flag: flag.name,
    undoVerified,
    gate: proof.bundle.gate,
    nativeOps: proof.metrics.nativeOps,
    clientOps: proof.metrics.clientOps,
    flagsmithRequests: harness.flagRequests,
    beforeTranscript: before.transcript,
    afterTranscript: after.transcript,
    measuredAt: new Date().toISOString(),
  };
  writeFileSync(
    join(base, "measurement.json"),
    JSON.stringify(evidence, null, 2),
  );
  writeFileSync(
    join(footage, "native-measurement.json"),
    JSON.stringify(evidence, null, 2),
  );
  writeFileSync(join(footage, "native-before-tree.txt"), before.transcript);
  writeFileSync(join(footage, "native-after-tree.txt"), after.transcript);
  console.log(JSON.stringify(evidence));
} finally {
  if (flag && !undoVerified)
    try {
      await flag.rollout(0);
      undoVerified = true;
    } catch {
      console.error(
        "Owned S11 self-hosted feature could not be reset; manual check required",
      );
    }
  await browser?.close();
  await harness?.close();
  await new Promise<void>((ok) => server.close(() => ok()));
}
