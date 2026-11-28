import { exposureFromEvaluation } from "./l3-exposure.mjs";
/** SIMULATED personas run actual browser tasks; arm names are never an outcome input. */
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Flagsmith } from "@flagsmith/nodejs";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { settings } from "./l3-v2-admin.mjs";
import {
  NEEDS,
  EMPTY_STATES,
  transientPayload,
  rulesFromFlags,
} from "../runtime/l3-needs.js";
export async function overloadPersona(page, { tolerance = 0 } = {}) {
  // Outcome uses observed page barriers and completed task only; no experiment/arm labels.
  const barriers = await page.evaluate(() => {
    const visible = (el) =>
      !!el.getClientRects().length &&
      getComputedStyle(el).visibility !== "hidden";
    const motion = [...document.querySelectorAll("*")].filter(
      (el) =>
        visible(el) &&
        getComputedStyle(el).animationName !== "none" &&
        getComputedStyle(el).animationPlayState !== "paused",
    ).length;
    const distractions = [
      ...document.querySelectorAll(
        "aside,[role=complementary],[data-lift-marketing]",
      ),
    ].filter(visible).length;
    return { motion, distractions };
  });
  if (barriers.motion + barriers.distractions > tolerance)
    return {
      completed: false,
      reason:
        "SIMULATED overload persona left after observing competing motion/content",
      barriers,
    };
  try {
    const field = page.getByLabel("Workshop name", { exact: true });
    await field.fill("Drawing");
    const next = page.getByRole("button", { name: "Next step", exact: true });
    if (await next.isVisible()) await next.click();
    await page.getByLabel("First name", { exact: true }).fill("Demo");
    await page
      .getByRole("button", { name: "Reserve my place", exact: true })
      .click();
    const completed = await page
      .getByText("SIMULATED task complete · Your place is reserved.", {
        exact: true,
      })
      .isVisible();
    return {
      completed,
      reason: completed
        ? "Observed completion confirmation"
        : "No completion confirmation",
      barriers,
    };
  } catch {
    return {
      completed: false,
      reason: "Could not complete the visible form",
      barriers,
    };
  }
}
export async function run({
  n = 24,
  url = "http://127.0.0.1:4180/v2.html",
  output = "data/l3-v2-experiment.json",
  selfhost = process.argv.includes("--selfhost") ? true : undefined,
  gateOnly = false,
} = {}) {
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
    throw new Error("Experiment traffic is loopback-only");
  const s = settings({ selfhost }),
    browser = await chromium.launch();
  const evidence = {
    source: "SIMULATED",
    gate: [],
    visits: [],
    eventBatches: [],
  };
  try {
    // Each response and the union must pass axe before any event-producing persona traffic.
    const gate = await browser.newContext();
    const p = await gate.newPage();
    await p.addInitScript(() => {
      window.__LIFT_L3_V2_NO_AUTO__ = true;
    });
    await p.goto(url);
    for (const need of ["original", ...NEEDS, "all"]) {
      await p.evaluate(async (need) => {
        window.gateResponse?.destroy();
        const { createResponses } = await import("/runtime/l3-responses.js");
        window.gateResponse = createResponses(document);
        window.gateResponse.apply(
          Object.fromEntries(
            [
              "overload",
              "reading_difficulty",
              "motor_difficulty",
              "time_pressure",
              "lost_memory",
              "form_struggle",
            ].map((n) => [n, need === "all" || n === need]),
          ),
        );
      }, need);
      const results = await new AxeBuilder({ page: p })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      evidence.gate.push({
        need,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          targets: v.nodes.map((n) => n.target),
        })),
      });
    }
    await gate.close();
    mkdirSync("data", { recursive: true });
    writeFileSync(
      "data/l3-v2-gate.json",
      JSON.stringify(evidence.gate, null, 2),
    );
    if (evidence.gate.some((g) => g.violations.length))
      throw new Error(
        "Axe gate failed; no persona traffic or events sent. See data/l3-v2-gate.json",
      );
    if (gateOnly) return evidence;
    // Track only anonymous simulated exposure/outcome events, never any detected need or signal.
    const sdk = new Flagsmith({
      environmentKey: s.key,
      apiUrl: s.apiUrl,
      enableEvents: true,
      fetch: async (input, init) => {
        const res = await fetch(input, init);
        if (String(input).includes("events"))
          evidence.eventBatches.push({ status: res.status });
        return res;
      },
      eventProcessorConfig: { eventsApiUrl: s.eventsUrl },
    });
    try {
      for (let i = 0; i < n; i++) {
        const identity = `lift-l3-${randomUUID()}`;
        const ctx = await browser.newContext();
        await ctx.addInitScript(
          (identity) => sessionStorage.setItem("lift-l3-session-v2", identity),
          identity,
        );
        const page = await ctx.newPage();
        await page.goto(url);
        await page.waitForFunction(
          () => window.LiftL3V2 && !window.LiftL3V2.snapshot().offline,
        );
        // All personas receive exactly the same overload stimulus. No response forcing.
        await page.locator("[data-lift-demo-biometric]").fill("100");
        await page.waitForFunction(
          () => window.LiftL3V2.snapshot().states.overload,
        );
        // Wait for the real Flagsmith response even for control; don't branch on its name.
        await page.waitForFunction(
          () =>
            !window.LiftL3V2.snapshot().offline &&
            window.LiftL3V2.snapshot().evaluatedStates?.overload === true,
        );
        const snapshot = await page.evaluate(() => window.LiftL3V2.snapshot());
        const res = await fetch(s.apiUrl.replace(/\/?$/, "/") + "identities/", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Environment-Key": s.key,
          },
          body: JSON.stringify(transientPayload(identity, snapshot.states)),
        });
        if (!res.ok) throw new Error("Evaluation unavailable");
        const evaluated = await res.json();
        const flag = evaluated.flags.find(
          (f) => f.feature.name === "lift_l3_experiment",
        );
        if (flag.metadata?.experiment?.in_experiment !== true)
          throw new Error("Identity not enrolled in live experiment");
        sdk.trackExposureEvent(
          "lift_l3_experiment",
          exposureFromEvaluation(flag, identity),
        );
        const result = await overloadPersona(page, {
          tolerance: i % 4 === 0 ? 2 : 0,
        });
        sdk.trackEvent(
          result.completed ? "lift_l3_task_complete" : "lift_l3_abandon",
          { identifier: identity, metadata: { simulated: true } },
        );
        evidence.visits.push({
          identity,
          simulated: true,
          variantValue: flag.feature_state_value,
          variantKey: flag.variant,
          applied: snapshot.applied,
          ...result,
        });
        await ctx.close();
      }
      await sdk.flushEvents();
    } finally {
      await sdk.close();
    }
    evidence.summary = {
      visits: evidence.visits.length,
      completed: evidence.visits.filter((v) => v.completed).length,
      abandoned: evidence.visits.filter((v) => !v.completed).length,
    };
    mkdirSync("data", { recursive: true });
    writeFileSync(output, JSON.stringify(evidence, null, 2));
    return evidence;
  } finally {
    await browser.close();
  }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const get = (k, f) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? f : process.argv[i + 1];
  };
  run({
    n: Number(get("--n", "24")),
    url: get("--url", "http://127.0.0.1:4180/v2.html"),
    output: get("--output", "data/l3-v2-experiment.json"),
    gateOnly: process.argv.includes("--gate-only"),
  })
    .then((r) =>
      console.log(
        JSON.stringify({
          source: r.source,
          gate: r.gate,
          summary: r.summary,
          eventBatches: r.eventBatches,
        }),
      ),
    )
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
