import AxeBuilder from "@axe-core/playwright";
import { digest } from "./admin.ts";
import { PERSONAS, type PanelTask, type PersonaId } from "../panel/types.ts";
import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { addMeasurement, ledger, type Ledger } from "./measurements.ts";
import { score, overallScore } from "./stats.ts";
import type {
  Breach,
  Counts,
  GuardrailConfig,
  Report,
  RunPanel,
  Snapshot,
  Variant,
  GateEvidence,
} from "./types.ts";
export interface EvaluationFlag {
  feature: {
    id: number;
    name: string;
  };
  enabled: boolean;
  feature_state_value: unknown;
  [key: string]: unknown;
}
export function forcedFlags(
  flags: EvaluationFlag[],
  snapshot: Snapshot,
  variant: Variant,
): EvaluationFlag[] {
  if (
    flags.filter(
      (f) =>
        f.feature.id === snapshot.feature.id &&
        f.feature.name === snapshot.feature.name,
    ).length !== 1
  )
    throw new Error("Evaluation flag does not match Admin feature");
  return flags.map((f) =>
    f.feature.id === snapshot.feature.id
      ? {
          ...f,
          enabled:
            variant.id === null
              ? (snapshot.controlEnabled ??
                snapshot.state.environment_default.enabled)
              : true,
          feature_state_value: variant.value,
        }
      : f,
  );
}
export async function scan(input: {
  snapshot: Snapshot;
  url: string;
  task: PanelTask;
  evaluationUrl: string;
  config: GuardrailConfig;
  runPanel: RunPanel;
  panelRevision: string;
  outputDir: string;
  evaluateIdentity?: (
    identifier: string,
    traits: Array<{
      trait_key: string;
      trait_value: string | number | boolean | null;
    }>,
  ) => Promise<EvaluationFlag[]>;
  panelConfig?: Parameters<RunPanel>[0]["config"];
}): Promise<Report> {
  if (!input.panelRevision?.trim())
    throw new Error("Panel source revision is required for cohort identity");
  const { snapshot, config: c } = input,
    base = new URL(
      input.evaluationUrl.endsWith("/")
        ? input.evaluationUrl
        : input.evaluationUrl + "/",
    );
  if (!["http:", "https:"].includes(base.protocol))
    throw new Error("Invalid evaluation API URL");
  const response = await fetch(new URL("flags/", base), {
    headers: { "X-Environment-Key": snapshot.scope.environmentKey },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error(`Evaluation API unavailable (${response.status})`);
  const flags = (await response.json()) as EvaluationFlag[];
  if (!Array.isArray(flags))
    throw new Error("Unsupported Flagsmith evaluation response");
  const gates: GateEvidence[] = [],
    panels: Report["panels"] = [],
    byNeed = new Map<PersonaId, Record<string, Counts>>();
  for (const need of PERSONAS)
    byNeed.set(
      need,
      Object.fromEntries(
        snapshot.variants.map((v) => [
          v.key,
          { successes: 0, n: 0, errors: 0 },
        ]),
      ),
    );
  // Sequential by design: the Panel owns one browser and constrained personas at a time.
  const ledgers = new Map<string, Ledger>();
  for (const variant of snapshot.variants) {
    const sampleScope = `guardrail:${digest({ url: input.url, project: snapshot.scope.project, flag: snapshot.feature.id, variant: variant.key, revision: snapshot.fingerprint, panelRevision: input.panelRevision })}`;
    const payload = forcedFlags(flags, snapshot, variant);
    for (let trial = 0; trial < c.trials; trial++) {
      const forcingErrors = new Set<PersonaId>();
      const seed = c.seed + trial,
        out = resolve(
          input.outputDir,
          `variant-${variant.id ?? "control"}`,
          String(seed),
        );
      const report = await input.runPanel({
        task: input.task,
        seed,
        sampleScope,
        outputDir: out,
        config: input.panelConfig,
        pageFactory: async (context, persona) => {
          const hits = new Set<string>();
          const targetOrigin = new URL(input.url).origin;
          await context.route("**/*", (route) => {
            const request = route.request();
            const read = ["GET", "HEAD", "OPTIONS"].includes(request.method());
            const allowedLocal =
              input.task.allowMutations &&
              new URL(request.url()).origin === targetOrigin &&
              ["127.0.0.1", "localhost", "[::1]"].includes(
                new URL(input.url).hostname,
              );
            return read || allowedLocal
              ? route.fallback()
              : route.abort("blockedbyclient");
          });
          await context.route(
            (url) =>
              url.origin === base.origin &&
              [
                base.pathname + "flags/",
                base.pathname + "identities/",
              ].includes(url.pathname),
            async (route) => {
              const req = route.request();
              if (
                req.headers()["x-environment-key"] !==
                snapshot.scope.environmentKey
              ) {
                await route.abort("blockedbyclient");
                return;
              }
              const requestUrl = new URL(req.url()),
                identity = requestUrl.pathname.endsWith("/identities/");
              if (req.method() === "OPTIONS") {
                await route.fulfill({
                  status: 204,
                  headers: {
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Headers":
                      "X-Environment-Key,Content-Type",
                    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
                  },
                });
                return;
              }
              try {
                let evaluated = payload,
                  traits: Array<{
                    trait_key: string;
                    trait_value: string | number | boolean | null;
                  }> = [];
                if (identity) {
                  if (!input.evaluateIdentity)
                    throw new Error(
                      "Identity forcing requires read-only local evaluation with a server key",
                    );
                  // Identity requests with only a persisted identifier cannot reproduce server-stored traits.
                  if (req.method() !== "POST")
                    throw new Error(
                      "Identity GET relies on persisted traits; supply a transient POST or a custom adapter",
                    );
                  const body = req.postDataJSON() as {
                    identifier: string;
                    traits?: typeof traits;
                  };
                  traits = body.traits ?? [];
                  evaluated = forcedFlags(
                    await input.evaluateIdentity(body.identifier, traits),
                    snapshot,
                    variant,
                  );
                }
                await route.fulfill({
                  status: 200,
                  contentType: "application/json",
                  headers: {
                    "Access-Control-Allow-Origin": "*",
                    "Cache-Control": "no-store",
                  },
                  body: JSON.stringify(
                    identity ? { flags: evaluated, traits } : evaluated,
                  ),
                });
                hits.add(req.url());
              } catch {
                forcingErrors.add(persona);
                await route.abort("blockedbyclient");
              }
            },
          );
          const page = await context.newPage();
          await page.goto(input.url, {
            waitUntil: "domcontentloaded",
            timeout: 20000,
          });
          const deadline = Date.now() + 10000;
          while (!hits.size && Date.now() < deadline)
            await page.waitForTimeout(100);
          if (!hits.size)
            throw new Error(
              "Variant forcing unverified: no matching Flagsmith evaluation request; local/server evaluation needs a custom pageFactory adapter",
            );
          if (!gates.some((g) => g.variant === variant.key)) {
            const result = await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
              .analyze();
            gates.push({
              snapshotFingerprint: snapshot.fingerprint,
              variant: variant.key,
              valueHash: digest(variant.value),
              url: input.url,
              checkedAt: new Date().toISOString(),
              passed: result.violations.length === 0,
              violations: result.violations.map((v) => v.id),
            });
          }
          return page;
        },
      });
      if (
        report.schemaVersion !== 1 ||
        report.label !== "SIMULATED" ||
        report.seed !== seed ||
        digest({
          ...report.task,
          allowMutations: !!report.task.allowMutations,
        }) !==
          digest({ ...input.task, allowMutations: !!input.task.allowMutations })
      )
        throw new Error("Panel provenance mismatch");
      panels.push({ variant: variant.key, seed, report });
      for (const need of PERSONAS) {
        const results = report.before.results.filter((r) => r.persona === need),
          count = byNeed.get(need)![variant.key];
        if (results.length !== 1 || forcingErrors.has(need)) {
          count.errors++;
          continue;
        }
        const key = variant.key + ":" + need;
        let seen = ledgers.get(key);
        if (!seen) {
          seen = ledger();
          ledgers.set(key, seen);
        }
        addMeasurement(count, results[0], seen, sampleScope, report.config);
      }
    }
  }
  const cards = PERSONAS.map((need) => score(need, byNeed.get(need)!, c));
  cards.push(overallScore(cards, c));
  const breaches: Breach[] = [];
  for (const card of cards.filter((c) => c.need !== "overall")) {
    const control = card.variants.$control;
    for (const [key, s] of Object.entries(card.variants)) {
      if (
        s.n < c.minBreachSamples ||
        s.rate === null ||
        s.errors > 0 ||
        s.incomplete
      )
        continue;
      const reasons: string[] = [];
      if (s.rate < c.completionThreshold)
        reasons.push(
          `Completion ${s.rate.toFixed(3)} below ${c.completionThreshold}`,
        );
      if (
        key !== "$control" &&
        control.n >= c.minBreachSamples &&
        control.rate !== null &&
        control.rate - s.rate > c.maxDrop
      )
        reasons.push(
          `Drop ${(control.rate - s.rate).toFixed(3)} exceeds ${c.maxDrop}`,
        );
      if (reasons.length) {
        const eligible = Object.entries(card.variants)
          .filter(
            ([, v]) =>
              v.n >= c.minBreachSamples &&
              v.errors === 0 &&
              v.rate !== null &&
              v.rate >= c.completionThreshold,
          )
          .sort((a, b) => b[1].rate! - a[1].rate!);
        breaches.push({
          need: card.need as PersonaId,
          variant: key,
          rate: s.rate,
          controlRate: control.rate,
          reasons,
          fallback: eligible[0]?.[0] ?? null,
        });
      }
    }
  }
  const report: Report = {
    schemaVersion: 1,
    label: "SIMULATED",
    createdAt: new Date().toISOString(),
    snapshot,
    panelRevision: input.panelRevision,
    config: c,
    control: "$control",
    gates,
    cards,
    breaches,
    panels,
    limitations: [
      "SIMULATED constrained agents, not disabled user research, compliance or real conversion traffic.",
      "Beta(1,1) prior; equal-tail Monte Carlo credible intervals; probabilityBest is local posterior belief, not Flagsmith experiment win probability.",
      "Overall pools five equally weighted needs; it does not estimate the organisation audience mix.",
      "Repeated deterministic/heuristic trials are correlated; more seeds do not create independent human observations.",
      "Transient identity POSTs are evaluated offline from a fresh environment document; persisted identity GET traits are unsupported and count as infrastructure errors.",
      "Only browser remote-evaluation requests at the configured API URL are forced. Server/local SDKs need a custom adapter. Missing forcing is an infrastructure error, not failure.",
      "Proposed safety fallback is best observed above threshold; a fallback is not a statistically established per-need winner.",
    ],
  };
  await mkdir(input.outputDir, { recursive: true });
  await writeFile(
    resolve(input.outputDir, "report.json"),
    JSON.stringify(report, null, 2),
  );
  return report;
}
