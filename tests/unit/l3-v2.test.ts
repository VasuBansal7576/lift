import { afterEach, describe, it, expect, vi } from "vitest";
import { Window } from "happy-dom";
import config from "../../runtime/l3-config.json" with { type: "json" };
import {
  NEEDS,
  EMPTY_STATES,
  needScores,
  transientPayload,
  rulesFromFlags,
  validateConfig,
} from "../../runtime/l3-needs.js";
import { createBalancer } from "../../runtime/l3-v2.js";
import { createResponses } from "../../runtime/l3-responses.js";
import { readSessionCookie } from "../../runtime/l3-session.js";
import { evaluateTraces } from "../../scripts/l3-eval.mjs";
import { generateTraces } from "../../scripts/l3-traces.mjs";
const windows: Window[] = [];
afterEach(() => {
  for (const w of windows) w.happyDOM.abort();
  windows.length = 0;
  vi.useRealTimers();
});
function page() {
  const win = new Window({ url: "http://localhost:4180/" });
  windows.push(win);
  win.document.body.innerHTML =
    '<main><h1>Task</h1><p>Readable article.</p><aside hidden>Promotion</aside><form><fieldset><legend>First</legend><label>Name<input required></label></fieldset><fieldset><legend>Last</legend><input required></fieldset><button type="submit">Done</button></form></main>';
  return win;
}
const flags = (states = Object.fromEntries(NEEDS.map((n) => [n, true]))) => ({
  flags: [
    {
      feature: { name: "lift_l3_experiment" },
      enabled: true,
      feature_state_value: '{"adapt":true}',
    },
    ...NEEDS.map((n) => ({
      feature: { name: `lift_l3_${n}` },
      enabled: states[n],
    })),
  ],
});
describe("L3 v2", () => {
  it("keeps six states separate and never includes raw data in transient wire payload", () => {
    const scores = needScores(
      [],
      { reducedMotion: true },
      10000,
      config,
    ).scores;
    expect(scores.overload).toBeGreaterThan(0.62);
    expect(scores.reading_difficulty).toBe(0);
    const payload = transientPayload("anonymous", {
      ...EMPTY_STATES(),
      overload: true,
    });
    expect(payload.transient).toBe(true);
    expect(payload.traits).toHaveLength(6);
    expect(
      payload.traits.every(
        (t) => t.transient && typeof t.trait_value === "boolean",
      ),
    ).toBe(true);
  });
  it("counts high frequency small jitter without confusing a smooth pointer path", () => {
    const jitter = Array.from({ length: 80 }, (_, i) => ({
      kind: "pointer",
      t: i * 20,
      x: i % 2 ? 302 : 298,
      y: 200,
    }));
    expect(
      needScores(jitter, {}, 2000, config).scores.motor_difficulty,
    ).toBeGreaterThan(0.62);
    const smooth = jitter.map((e, i) => ({ ...e, x: i * 3 }));
    expect(needScores(smooth, {}, 2000, config).scores.motor_difficulty).toBe(
      0,
    );
  });
  it("requires two failed attempts and ignores keyboard clicks for rage", () => {
    expect(
      needScores([{ kind: "formFailure", t: 1 }], {}, 100, config).scores
        .form_struggle,
    ).toBeLessThan(0.62);
    expect(
      needScores(
        [
          { kind: "formFailure", t: 1 },
          { kind: "formFailure", t: 2 },
        ],
        {},
        100,
        config,
      ).scores.form_struggle,
    ).toBeGreaterThan(0.62);
    expect(
      needScores(
        [1, 2, 3].map((t) => ({ kind: "click", t, detail: 0, x: 1, y: 1 })),
        {},
        100,
        config,
      ).features.rage,
    ).toBe(0);
  });
  it("requires an evaluated experiment and individual flag; no local bypass", () => {
    expect(
      rulesFromFlags(flags(), { ...EMPTY_STATES(), overload: true }).overload,
    ).toBe(true);
    expect(
      Object.values(rulesFromFlags({ flags: [] }, { overload: true })).every(
        (x) => !x,
      ),
    ).toBe(true);
    expect(
      rulesFromFlags(flags({ overload: false }), { overload: true }).overload,
    ).toBe(false);
  });
  it("rejects stale and malformed edge state cookies", () => {
    const v = encodeURIComponent(
      JSON.stringify({
        id: "lift-l3-01234567-1234-1234-1234-012345678901",
        at: 1000,
        bits: "100000",
      }),
    );
    expect(
      readSessionCookie(`lift_l3_session=${v}`, 1500)?.states.overload,
    ).toBe(true);
    expect(readSessionCookie(`lift_l3_session=${v}`, 150000)).toBe(null);
    expect(readSessionCookie("lift_l3_session=bad")).toBe(null);
  });
  it("restores original hidden fields and values immediately on Undo/destroy", () => {
    const win = page();
    const doc = win.document as any;
    const original = doc.querySelector("form").innerHTML;
    doc.querySelector("input").value = "retained";
    const r = createResponses(doc);
    r.apply({ ...EMPTY_STATES(), overload: true, form_struggle: true });
    expect(doc.querySelector("#lift-l3-banner").hidden).toBe(false);
    expect(doc.querySelectorAll("fieldset[hidden]")).toHaveLength(1);
    r.apply(EMPTY_STATES());
    expect(doc.querySelector("form").innerHTML).toBe(original);
    expect(doc.querySelector("input").value).toBe("retained");
    expect(doc.querySelector("aside").hidden).toBe(true);
    r.destroy();
    expect(doc.querySelector("[data-lift-l3-ui]")).toBe(null);
  });
  it("never applies an in-flight response after stop and can restart cleanly", async () => {
    const win = page();
    let finish: any;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const b = createBalancer({
      doc: win.document as any,
      config,
      connection: {
        flagsmithApiUrl: "http://localhost/",
        flagsmithEnvironmentKey: "public",
      },
      fetchImpl,
    });
    b.start();
    b.stop();
    finish({ ok: true, json: async () => flags() });
    await Promise.resolve();
    await Promise.resolve();
    expect(b.snapshot().applied).toEqual({});
    expect(b.snapshot().running).toBe(false);
    b.start();
    expect(win.document.querySelectorAll("#lift-l3-banner")).toHaveLength(1);
    b.stop();
  });
  it("preserves user-started playback and original autoplay markup", () => {
    const win = page();
    const doc = win.document as any;
    const auto = doc.createElement("video"),
      manual = doc.createElement("video");
    auto.setAttribute("autoplay", "autoplay");
    manual.setAttribute("autoplay", "");
    doc.body.append(auto, manual);
    auto.pause = vi.fn();
    manual.pause = vi.fn();
    const r = createResponses(doc);
    manual.dispatchEvent(new win.Event("pointerdown", { bubbles: true }));
    manual.dispatchEvent(new win.Event("play"));
    r.apply({ ...EMPTY_STATES(), overload: true });
    expect(auto.pause).toHaveBeenCalledOnce();
    expect(manual.pause).not.toHaveBeenCalled();
    expect(auto.muted).toBe(true);
    r.apply(EMPTY_STATES());
    expect(auto.getAttribute("autoplay")).toBe("autoplay");
    expect(auto.muted).toBe(false);
    r.destroy();
  });
  it("rejects invalid tunables and evaluates disjoint corpus seeds", () => {
    expect(() =>
      validateConfig({
        ...config,
        hysteresis: { ...config.hysteresis, exitThreshold: 0.9 },
      }),
    ).toThrow();
    for (const seed of [4180, 9447]) {
      const result = evaluateTraces(config, generateTraces({ count: 3, seed }));
      expect(result.metrics.flapCount).toBe(0);
      expect(result.metrics.falsePositiveRate).toBe(0);
      expect(result.metrics.entriesMeasured).toBe(18);
    }
  });
});
