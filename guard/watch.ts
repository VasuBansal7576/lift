import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { CrawlPolicy } from "../fixer/policy.ts";
import { collect } from "../fixer/scan.ts";
import { installRuntime } from "../fixer/runtime.ts";
import { stripSecretsFromText } from "../orchestrator/src/secrets.ts";
import { recheck } from "../fixer/recheck.ts";
import { evaluateUrl } from "../fixer/evaluate.ts";
import { loadConfig } from "../fixer/config.ts";
import { OwnerFlag } from "../fixer/flags.ts";
import { digest } from "../fixer/writer.ts";
import { renderReport, escapeHtml } from "../fixer/report.ts";
import { regressions } from "./compare.ts";
import { stageLocalCandidate } from "./stage.ts";
import type { Approval } from "../fixer/server.ts";
import type { FixerConfig, SiteResult, ScanSnapshot } from "../fixer/types.ts";
export interface GuardEvent {
  at: string;
  type: string;
  message: string;
}
export function approvedBaseline(
  result: SiteResult,
  approval: Approval,
  url: string,
) {
  if (
    !result.gate.passed ||
    approval.revoked ||
    approval.rollout <= 0 ||
    approval.specDigest !== digest(result.spec) ||
    approval.url !== result.finalUrl ||
    new URL(url).href !== new URL(result.url).href
  )
    throw new Error(
      "Guard requires a matching, non-revoked approved result and receipt",
    );
  if (
    approval.flag !==
    "lift_s2_" +
      digest({ url: result.finalUrl, specId: result.spec.id }).slice(0, 20)
  )
    throw new Error("Approval flag does not match baseline");
}
export class DeployGuard {
  readonly events: GuardEvent[] = [];
  private stopped = false;
  private fingerprints = new Set<string>();
  private approved: boolean;
  private rollout = 0;
  private flag: OwnerFlag;
  private readonly root: string;
  constructor(
    readonly baseline: SiteResult,
    readonly approval: Approval,
    readonly c: FixerConfig,
    out: string,
    private options: {
      edgeConfig?: string;
      edgeState?: string;
      approvalFile?: string;
    } = {},
  ) {
    approvedBaseline(baseline, approval, baseline.url);
    this.flag = new OwnerFlag(baseline.finalUrl, baseline.spec.id);
    this.root = resolve(out);
    mkdirSync(this.root, { recursive: true });
    this.approved = true;
    // Keep the durable alert history; never replace the approved baseline on restart.
    const history = join(this.root, "events.json");
    if (existsSync(history))
      this.events.push(...JSON.parse(readFileSync(history, "utf8")));
  }
  private log(type: string, message: string) {
    this.events.push({ at: new Date().toISOString(), type, message });
    const file = join(this.root, "events.json");
    writeFileSync(file + ".tmp", JSON.stringify(this.events, null, 2));
    renameSync(file + ".tmp", file);
    const lines = this.events.map((e) => `${e.at} · ${e.type} · ${e.message}`);
    writeFileSync(
      join(this.root, "alert.txt"),
      "Subject: Lift deploy guard — owner review needed\n\n" +
        lines.join("\n") +
        "\n\nNo email sent. New repairs require owner approval.\n",
    );
    writeFileSync(
      join(this.root, "index.html"),
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>Lift deploy guard</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:18px/1.6 system-ui;background:#f5f8f7;color:#172638;max-width:1000px;margin:auto;padding:24px}li{margin:12px 0}code{overflow-wrap:anywhere}</style><main><h1>Deploy guard · owner alert</h1><p>Approved baseline: <code>${escapeHtml(this.baseline.scannedAt)}</code></p><p>Live flag rollout: ${this.rollout}%. New repairs remain at 0% and require review. This watcher must remain running; a stopped watcher cannot detect deploys.</p><ol>${lines.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol><p><a href="candidate/report.html">Latest guarded candidate report</a></p></main>`,
    );
    console.log(JSON.stringify(this.events.at(-1)));
  }
  private revokeReceipt() {
    const revoked = JSON.stringify(
      { ...this.approval, revoked: true, rollout: 0 },
      null,
      2,
    );
    writeFileSync(join(this.root, "revoked-approval.json"), revoked);
    if (this.options.approvalFile)
      writeFileSync(this.options.approvalFile, revoked, { mode: 0o600 });
  }
  async start() {
    const state = await this.flag.ensure();
    this.rollout = state.rollout;
    if (state.rollout <= 0)
      throw new Error(
        "Approved baseline flag is currently at 0%; approve it before starting guard",
      );
    this.log(
      "watching",
      "Watching the exact approved baseline; no baseline replacement without a new receipt.",
    );
  }
  async tick() {
    try {
      // Reuse the existing watchdog gate, which includes runtime, axe, task and visual checks.
      const live = this.approved
        ? await recheck(this.baseline, this.c)
        : { passed: true, reason: "Already revoked" };
      if (!live.passed && this.approved) {
        this.rollout = (await this.flag.rollout(0)).rollout;
        this.approved = false;
        this.revokeReceipt();
        this.log(
          "rollback",
          "Existing watchdog rejected approved fix: " +
            live.reason +
            ". Control restored and verified at 0%.",
        );
      }
      const policy = new CrawlPolicy(this.c);
      await policy.allow(this.baseline.finalUrl, false);
      const browser = await chromium.launch({ headless: true });
      let current: ScanSnapshot;
      try {
        const context = await browser.newContext({ serviceWorkers: "block" });
        await policy.install(context);
        await installRuntime(context);
        const page = await context.newPage();
        const response = await page.goto(this.baseline.finalUrl, {
          waitUntil: "domcontentloaded",
          timeout: this.c.navigationTimeoutMs,
        });
        if (
          !response?.ok() ||
          !/text\/html/i.test(response.headers()["content-type"] || "")
        )
          throw new Error("Origin not successful HTML");
        await page.waitForTimeout(this.c.settleMs);
        current = {
          ...(await collect(page, this.c)),
          tasks: this.baseline.before.tasks,
          tree: "",
        };
      } finally {
        await browser.close();
      }
      const changes = regressions(this.baseline.before, current);
      if (!changes.length) {
        this.log(
          "checked",
          "No new measured violations, removed labels or threshold contrast drops.",
        );
        return;
      }
      const fingerprint = digest(changes);
      // Repeated outages and unresolved deploys never promote themselves into a baseline.
      if (this.fingerprints.has(fingerprint)) {
        this.log(
          "pending",
          "Known regression still present; owner review remains pending.",
        );
        return;
      }
      this.log("detected", changes.join("; "));
      // Hold the SAME existing owner flag at 0%; don't make a new flag per deploy.
      this.rollout = (await this.flag.rollout(0)).rollout;
      this.approved = false;
      this.log(
        "held",
        "Existing flag verified at 0%; generating a candidate, with no new traffic.",
      );
      this.revokeReceipt();
      const candidateDir = join(this.root, "candidate");
      const candidate = await evaluateUrl(
        this.baseline.finalUrl,
        this.c,
        candidateDir,
        undefined,
        { record: false },
      );
      candidate.spec.id = this.baseline.spec.id; // existing flag option identity, exact candidate still needs new digest approval
      candidate.spec.scope = {
        pathname: new URL(candidate.finalUrl).pathname,
        search: new URL(candidate.finalUrl).search,
      };
      writeFileSync(
        join(candidateDir, "result.json"),
        JSON.stringify(candidate, null, 2),
      );
      writeFileSync(
        join(candidateDir, "spec.json"),
        JSON.stringify(candidate.spec, null, 2),
      );
      writeFileSync(
        join(candidateDir, "config.json"),
        JSON.stringify(this.c, null, 2),
      );
      writeFileSync(join(candidateDir, "report.html"), renderReport(candidate));
      if (
        candidate.gate.passed &&
        this.options.edgeConfig &&
        this.options.edgeState
      ) {
        await stageLocalCandidate(
          candidate,
          candidateDir,
          this.options.edgeConfig,
          this.options.edgeState,
        );
        this.log(
          "staged-local",
          "Guarded candidate replaced the same spec key in LOCAL Worker KV, behind the existing flag at 0%. No public deployment.",
        );
      }
      this.fingerprints.add(fingerprint);
      this.log(
        candidate.gate.passed ? "patch-prepared" : "patch-blocked",
        `${candidate.spec.ops.length} shared-fixer repairs tested in an isolated page; ${candidate.gate.passed ? "gate passed" : "gate blocked: " + candidate.gate.reasons.join("; ")}. Existing flag remains at 0%. Candidate at candidate/report.html; review the exact new digest before any rollout; remote Worker changes need explicit deployment approval.`,
      );
      this.log(
        "alert",
        "Local report + email-ready alert.txt updated. No email sent. No public deployment performed.",
      );
    } catch (error) {
      console.error(
        "Guard diagnostic: " +
          stripSecretsFromText(
            error instanceof Error ? error.message : "Unknown failure",
          ).slice(0, 300),
      );
      try {
        this.rollout = (await this.flag.rollout(0)).rollout;
        this.approved = false;
        this.revokeReceipt();
        this.log(
          "monitor-error",
          "Scan or service failed. Verified control at 0%; retry next interval, no healthy result claimed.",
        );
      } catch {
        this.log(
          "rollback-unavailable",
          "Flagsmith unavailable; rollback could not be verified. Owner must check the existing flag manually.",
        );
      }
    }
  }
  stop() {
    this.stopped = true;
  }
  async run(intervalMs: number) {
    if (
      !Number.isFinite(intervalMs) ||
      intervalMs < 10000 ||
      intervalMs > 86400000
    )
      throw new Error("Guard interval is milliseconds, 10000..86400000");
    await this.start();
    while (!this.stopped) {
      await this.tick();
      // Sequential ticks, bounded idle slices for responsive SIGINT/SIGTERM. Never overlapping browsers.
      const until = Date.now() + intervalMs;
      while (!this.stopped && Date.now() < until)
        await new Promise((r) =>
          setTimeout(r, Math.min(250, until - Date.now())),
        );
    }
  }
}
export async function guardCommand(url: string, argv: string[]) {
  const arg = (key: string, fallback?: string) => {
    const i = argv.indexOf(key);
    return i < 0 ? fallback : argv[i + 1];
  };
  if (!arg("--baseline") || !arg("--approval"))
    throw new Error(
      "lift guard <url> --baseline result.json --approval approval.json [--interval 60000] [--out artifacts/guard]",
    );
  const baseline = JSON.parse(
    readFileSync(resolve(arg("--baseline")!), "utf8"),
  );
  const receipt = JSON.parse(readFileSync(resolve(arg("--approval")!), "utf8"));
  approvedBaseline(baseline, receipt, url);
  if (!!arg("--edge-config") !== !!arg("--edge-state"))
    throw new Error(
      "Local staging requires both --edge-config and --edge-state",
    );
  const c = loadConfig(arg("--config"));
  // Guard runs rule-only by default: no shared model quota or background inference.
  c.gemini.enabled = false;
  c.vision.local.enabled = false;
  c.ocr.enabled = false;
  const guard = new DeployGuard(
    baseline,
    receipt,
    c,
    arg("--out", "artifacts/guard")!,
    {
      edgeConfig: arg("--edge-config"),
      edgeState: arg("--edge-state"),
      approvalFile: resolve(arg("--approval")!),
    },
  );
  const stop = () => guard.stop();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    await guard.run(Number(arg("--interval", "60000")));
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
