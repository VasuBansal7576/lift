/** On-device features. Events contain no key values, field values, text, or URLs. */
export const NEEDS = Object.freeze([
  "overload",
  "reading_difficulty",
  "motor_difficulty",
  "time_pressure",
  "lost_memory",
  "form_struggle",
]);
export const traitName = (need) => `lift_state_${need}`;
export const flagName = (need) => `lift_l3_${need}`;
export const segmentName = (need) => `lift_l3_need_${need}`;
export const clamp = (v) =>
  Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
const ramp = (v, low, high) => clamp((v - low) / (high - low));
export function validateConfig(c) {
  const h = c?.hysteresis;
  if (c?.version !== 2 || !h || h.exitThreshold >= h.enterThreshold)
    throw new Error("Invalid L3 config");
  for (const [k, v] of Object.entries(h))
    if (!Number.isFinite(v) || v < 0 || (k.includes("Threshold") && v > 1))
      throw new Error("Invalid hysteresis");
  for (const k of [
    "windowMs",
    "sampleLimit",
    "tickMs",
    "requestTimeoutMs",
    "refreshMs",
    "cookieTtlMs",
  ])
    if (!Number.isFinite(c[k]) || c[k] <= 0) throw new Error(`Invalid ${k}`);
  for (const v of Object.values(c.signals || {}))
    if (!Number.isFinite(v) || v <= 0)
      throw new Error("Invalid signal threshold");
  for (const need of NEEDS) {
    if (!c.weights?.[need] || !Object.keys(c.weights[need]).length)
      throw new Error("Missing weights");
    for (const v of Object.values(c.weights[need]))
      if (!Number.isFinite(v) || v < 0 || v > 1)
        throw new Error("Invalid weight");
  }
  return c;
}
export function needScores(events, context, now, config) {
  const s = config.signals;
  const recent = events.filter(
    (e) => e.t <= now && e.t >= now - config.windowMs,
  );
  const count = (kind) => recent.filter((e) => e.kind === kind).length;
  const pointer = recent.filter((e) => e.kind === "pointer");
  let turns = 0;
  for (let i = 2; i < pointer.length; i++) {
    const [a, b, c] = pointer.slice(i - 2, i + 1);
    const dx = b.x - a.x,
      dy = b.y - a.y,
      ex = c.x - b.x,
      ey = c.y - b.y;
    const first = Math.hypot(dx, dy),
      second = Math.hypot(ex, ey);
    if (
      b.t - a.t > 0 &&
      c.t - b.t > 0 &&
      b.t - a.t <= s.jitterMaxIntervalMs &&
      c.t - b.t <= s.jitterMaxIntervalMs &&
      first >= 1 &&
      second >= 1 &&
      first <= s.jitterMaxStepPx &&
      second <= s.jitterMaxStepPx &&
      dx * ex + dy * ey < 0
    )
      turns++;
  }
  const clicks = recent.filter((e) => e.kind === "click" && e.detail !== 0);
  const rage = clicks.some(
    (a) =>
      clicks.filter(
        (b) =>
          Math.abs(a.t - b.t) <= s.rageMs &&
          Math.hypot(a.x - b.x, a.y - b.y) <= s.rageRadiusPx,
      ).length >= s.rageCount,
  );
  const scrolls = recent.filter((e) => e.kind === "scroll");
  let backs = 0,
    distance = 0;
  for (let i = 1; i < scrolls.length; i++) {
    const dy = scrolls[i].y - scrolls[i - 1].y;
    distance += Math.abs(dy);
    if (dy < -80 && scrolls[i].t - scrolls[i - 1].t > 200) backs++;
  }
  const duration =
    scrolls.length > 1 ? (scrolls.at(-1).t - scrolls[0].t) / 1000 : 0;
  const f = {
    reducedMotion: +!!context.reducedMotion,
    reducedTransparency: +!!context.reducedTransparency,
    contrast: +!!context.contrast,
    forcedColors: +!!context.forcedColors,
    zoom: ramp(context.zoom || 1, s.zoomStart, s.zoomFull),
    largeFont: ramp(context.fontPx || 16, s.fontStartPx, s.fontFullPx),
    backspace: clamp(count("backspace") / s.backspaces),
    formError: clamp(count("formFailure") / s.formFailures),
    tabSwitch: clamp(count("tabReturn") / s.tabSwitches),
    hesitation:
      context.visible && context.taskActive
        ? ramp(now - context.lastAction, s.hesitationMs, s.hesitationFullMs)
        : 0,
    jitter: clamp(turns / s.jitterTurns),
    nearMiss: clamp(count("nearMiss") / s.nearMisses),
    rage: +rage,
    rereading: clamp(backs / s.scrollBacks),
    rapidScroll:
      duration > 0 ? clamp(distance / duration / s.rapidScrollPxPerSec) : 0,
    deadline: +!!context.deadline,
    biometric: context.demo ? clamp(context.biometric / 100) : 0,
  };
  /** @type {Record<string, number>} */
  const scores = {};
  for (const need of NEEDS)
    scores[need] = clamp(
      Object.entries(config.weights[need]).reduce(
        (n, [key, weight]) => n + (f[key] || 0) * weight,
        0,
      ),
    );
  return { scores, features: f };
}
export function transientPayload(identifier, states) {
  return {
    identifier,
    transient: true,
    traits: NEEDS.map((need) => ({
      trait_key: traitName(need),
      trait_value: states[need] === true,
      transient: true,
    })),
  };
}
/** Only evaluated enabled flags decide responses. Experiment value is explicit capability JSON. */
export function rulesFromFlags(payload, states) {
  if (!Array.isArray(payload?.flags)) throw new Error("Missing flags");
  const experiment = payload.flags.find(
    (f) => f.feature?.name === "lift_l3_experiment",
  );
  let enabled = false;
  try {
    enabled =
      experiment?.enabled === true &&
      JSON.parse(experiment.feature_state_value).adapt === true;
  } catch {
    /* off */
  }
  return Object.fromEntries(
    NEEDS.map((need) => [
      need,
      enabled &&
        states[need] === true &&
        payload.flags.some(
          (f) => f.feature?.name === flagName(need) && f.enabled === true,
        ),
    ]),
  );
}
export const EMPTY_STATES = () =>
  Object.fromEntries(NEEDS.map((n) => [n, false]));
