import { languageTrait } from "./language.js";
import { readSessionCookie } from "./l3-session.js";
import {
  NEEDS,
  EMPTY_STATES,
  validateConfig,
  needScores,
  transientPayload,
  rulesFromFlags,
} from "./l3-needs.js";
import { initialHysteresis, stepHysteresis } from "./l3-state.js";
import { createResponses } from "./l3-responses.js";
const COOKIE = "lift_l3_session",
  STORAGE = "lift-l3-session-v2",
  PREF = "lift-page-preferences-v2",
  OPTOUT = "lift-l3-undo-v2";
const ACTIONS = {
  overload: "quietMedia",
  reading_difficulty: "readingSupport",
  motor_difficulty: "largerTargets",
  time_pressure: "quietTimers",
  lost_memory: "taskRecap",
  form_struggle: "guidedForms",
};
const safeId = (id) => /^lift-l3-[a-f0-9-]{36}$/i.test(id || "");
/** @param {{doc?:any,config:any,connection?:any,fetchImpl?:any,now?:()=>number}} options */
export function createBalancer({
  doc = document,
  config,
  connection,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
} = {}) {
  validateConfig(config);
  const win = doc.defaultView;
  let running = false,
    generation = 0,
    events = [],
    machines = {},
    states = EMPTY_STATES(),
    scores = {},
    response = null,
    timer = 0,
    retry = 0,
    controller = null,
    inFlight = false,
    dirty = false,
    offline = true,
    lastSent = "",
    lastEval = 0,
    lastCookie = 0,
    lastAction = now(),
    hasTask = false,
    lastY = win.scrollY,
    hiddenAt = 0,
    failedForms = new WeakSet(),
    context = {};
  const off = [];
  let id = "";
  const get = (storage, key) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const put = (storage, key, value) => {
    try {
      if (value == null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch {}
  };
  const cookie = () => {
    doc.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify({ id, at: now(), bits: NEEDS.map((n) => (states[n] ? "1" : "0")).join("") }))}; Path=/; SameSite=Lax${win.location.protocol === "https:" ? "; Secure" : ""}`;
    lastCookie = now();
  };
  const clearCookie = () => {
    doc.cookie = `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  };
  const on = (target, event, fn, opts) => {
    target.addEventListener(event, fn, opts);
    off.push(() => target.removeEventListener(event, fn, opts));
  };
  function ingest(kind, sample = {}) {
    if (!running) return;
    events.push({ kind, t: now(), ...sample });
    events = events
      .filter((e) => e.t >= now() - config.windowMs)
      .slice(-config.sampleLimit);
  }
  function prefs() {
    return Object.fromEntries(
      [
        ["reducedMotion", "(prefers-reduced-motion: reduce)"],
        ["contrast", "(prefers-contrast: more)"],
        ["forcedColors", "(forced-colors: active)"],
        ["reducedTransparency", "(prefers-reduced-transparency: reduce)"],
      ].map(([key, q]) => [key, !!win.matchMedia?.(q).matches]),
    );
  }
  const optedOut = () => get(win.sessionStorage, OPTOUT) === "1";
  function remember() {
    const actions = Object.entries(ACTIONS)
      .filter(([need]) => response.active[need])
      .map(([, action]) => action);
    put(win.localStorage, PREF, JSON.stringify(actions));
    doc.dispatchEvent(
      new win.CustomEvent("lift:l3-preference", {
        detail: { message: "Page preferences saved on this device" },
      }),
    );
  }
  function undo() {
    put(win.sessionStorage, OPTOUT, "1");
    put(win.localStorage, PREF, null);
    generation++;
    controller?.abort();
    controller = null;
    inFlight = false;
    dirty = false;
    states = EMPTY_STATES();
    machines = Object.fromEntries(NEEDS.map((n) => [n, initialHysteresis()]));
    events = [];
    clearCookie();
    response.apply(states);
    lastSent = "";
    void evaluate();
  }
  async function evaluate() {
    if (!running) return;
    if (inFlight) {
      dirty = true;
      return;
    }
    clearTimeout(retry);
    const gen = generation;
    const sent = { ...states };
    const signature = JSON.stringify(sent);
    inFlight = true;
    dirty = false;
    controller = new AbortController();
    const abort = controller;
    const timeout = win.setTimeout(
      () => abort.abort(),
      config.requestTimeoutMs,
    );
    try {
      if (
        !connection?.flagsmithEnvironmentKey ||
        String(connection.flagsmithEnvironmentKey).startsWith("ser.")
      )
        throw new Error("No client key");
      const res = await fetchImpl(
        `${connection.flagsmithApiUrl.replace(/\/?$/, "/")}identities/`,
        {
          method: "POST",
          credentials: "omit",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            "X-Environment-Key": connection.flagsmithEnvironmentKey,
          },
          body: JSON.stringify(transientPayload(id, sent)),
          signal: abort.signal,
        },
      );
      if (!res.ok) throw new Error("Flagsmith unavailable");
      const payload = await res.json();
      if (!running || gen !== generation) return;
      // Never apply an obsolete response, including after an Undo or a newer detector transition.
      if (signature !== JSON.stringify(states)) {
        dirty = true;
        return;
      }
      const rules = rulesFromFlags(payload, sent);
      offline = false;
      lastSent = signature;
      lastEval = now();
      response.apply(optedOut() ? EMPTY_STATES() : rules);
      doc.dispatchEvent(
        new win.CustomEvent("lift:l3-evaluated", {
          detail: {
            identity: id,
            traits: [...transientPayload(id, sent).traits, ...languageTrait()],
            flags: payload.flags,
            rules,
            transient: true,
          },
        }),
      );
    } catch {
      if (running && gen === generation) {
        offline = true;
        response.apply(EMPTY_STATES());
        retry = win.setTimeout(
          () => void evaluate(),
          Math.min(config.refreshMs, 5000),
        );
      }
    } finally {
      win.clearTimeout(timeout);
      if (gen === generation) {
        inFlight = false;
        controller = null;
        if (dirty && running) void evaluate();
      }
    }
  }
  function tick() {
    if (!running) return;
    events = events
      .filter((e) => e.t >= now() - config.windowMs)
      .slice(-config.sampleLimit);
    const demo = doc.querySelector("[data-lift-demo-biometric]");
    context = {
      ...prefs(),
      zoom: Math.max(
        win.visualViewport?.scale || 1,
        win.outerWidth > 0 && win.innerWidth > 0
          ? win.outerWidth / win.innerWidth
          : 1,
      ),
      fontPx:
        parseFloat(win.getComputedStyle(doc.documentElement).fontSize) || 16,
      visible: doc.visibilityState !== "hidden",
      taskActive: hasTask,
      lastAction,
      deadline: !!doc.querySelector("[role=timer],.countdown,[data-countdown]"),
      demo: !!demo,
      biometric: demo ? Number(demo.value) || 0 : 0,
    };
    scores = needScores(events, context, now(), config).scores;
    let saved = [];
    try {
      saved = JSON.parse(get(win.localStorage, PREF) || "[]");
    } catch {}
    if (!Array.isArray(saved)) saved = [];
    let changed = false;
    for (const need of NEEDS) {
      const result = stepHysteresis(
        machines[need],
        saved.includes(ACTIONS[need]) ? 1 : scores[need],
        now(),
        config.hysteresis,
      );
      machines[need] = result.state;
      const next = !optedOut() && result.state.overstimulated;
      if (next !== states[need]) {
        states[need] = next;
        changed = true;
      }
    }
    if (!optedOut() && (changed || now() - lastCookie > config.cookieTtlMs / 3))
      cookie();
    if (
      changed ||
      (now() - lastEval >= config.refreshMs && !inFlight && !retry)
    )
      void evaluate();
    doc.dispatchEvent(
      new win.CustomEvent("lift:l3-state", {
        detail: {
          states: { ...states },
          scores: { ...scores },
          offline,
          holds: Object.fromEntries(
            NEEDS.map((n) => [
              n,
              {
                cooldownLeftMs: Math.max(0, machines[n].cooldownUntil - now()),
                enterPending: machines[n].enterStartedAt !== null,
                exitPending: machines[n].exitStartedAt !== null,
              },
            ]),
          ),
        },
      }),
    );
  }
  function bind() {
    on(
      doc,
      "pointermove",
      (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen")
          ingest("pointer", { x: e.clientX, y: e.clientY });
      },
      { passive: true },
    );
    const action = (e) => {
      if (e.target.closest?.("[data-lift-l3-ui]")) return;
      lastAction = now();
      hasTask = !!e.target.closest?.("form,main,article,[role=main]");
    };
    on(doc, "pointerdown", action, true);
    on(
      doc,
      "keydown",
      (e) => {
        action(e);
        if (
          e.key === "Backspace" &&
          !e.repeat &&
          e.target.matches?.("input,textarea,[contenteditable=true]")
        )
          ingest("backspace");
        if (
          e.key === "Escape" &&
          !e.defaultPrevented &&
          !e.isComposing &&
          !doc.querySelector("dialog[open],[aria-modal=true]") &&
          !e.target.matches?.("input,textarea,select,[contenteditable=true]")
        )
          undo();
      },
      true,
    );
    on(
      doc,
      "click",
      (e) => {
        if (e.target.closest?.("[data-lift-l3-ui]")) return;
        ingest("click", { x: e.clientX, y: e.clientY, detail: e.detail });
        if (
          e.detail === 0 ||
          e.target.closest?.(
            "button,a,input,select,label,[role=button],summary",
          )
        )
          return;
        for (const el of doc.querySelectorAll("button,a,input,[role=button]")) {
          const r = el.getBoundingClientRect();
          const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right),
            dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
          if (
            r.width > 0 &&
            r.height > 0 &&
            Math.hypot(dx, dy) <= config.signals.nearTargetPx
          ) {
            ingest("nearMiss");
            break;
          }
        }
      },
      { passive: true },
    );
    on(
      win,
      "scroll",
      () => {
        if (Math.abs(win.scrollY - lastY) > 2) {
          ingest("scroll", { y: win.scrollY });
          lastY = win.scrollY;
          lastAction = now();
        }
      },
      { passive: true },
    );
    on(doc, "visibilitychange", () => {
      if (doc.visibilityState === "hidden") hiddenAt = now();
      else {
        if (hiddenAt) ingest("tabReturn");
        hiddenAt = 0;
        lastAction = now();
      }
    });
    // Native validation emits one invalid event per field: count failed ATTEMPTS, never fields.
    const failure = (form) => {
      if (!form) return;
      if (!failedForms.has(form)) {
        failedForms.add(form);
        win.setTimeout(() => failedForms.delete(form), 0);
        ingest("formFailure");
      }
    };
    on(doc, "invalid", (e) => failure(e.target.form), true);
    on(doc, "submit", (e) => {
      if (!e.target.checkValidity()) failure(e.target);
    });
    on(doc, "lift:validation-error", (e) =>
      failure(e.target.closest?.("form")),
    ); // custom validators opt in; no field contents
    on(win, "pagehide", () => stop());
  }
  function start() {
    if (running) return;
    running = true;
    generation++;
    machines = Object.fromEntries(NEEDS.map((n) => [n, initialHysteresis()]));
    const previous = readSessionCookie(doc.cookie, now(), config.cookieTtlMs);
    id = get(win.sessionStorage, STORAGE);
    if (!safeId(id)) id = previous?.id || `lift-l3-${crypto.randomUUID()}`;
    put(win.sessionStorage, STORAGE, id);
    states =
      previous?.id === id && !optedOut() ? previous.states : EMPTY_STATES();
    for (const need of NEEDS)
      if (states[need]) {
        machines[need].overstimulated = true;
        machines[need].cooldownUntil = now() + config.hysteresis.cooldownMs;
      }
    response = createResponses(doc, {
      undo,
      keep: remember,
      summarize: connection?.summaryUrl
        ? async (text) => {
            const res = await fetchImpl(connection.summaryUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text, preferredLanguage: languageTrait()[0]?.trait_value || "" }),
              signal: AbortSignal.timeout(config.requestTimeoutMs * 3),
            });
            if (!res.ok) throw new Error("Summary unavailable");
            return res.json();
          }
        : undefined,
    });
    bind();
    if (!optedOut()) cookie();
    void evaluate();
    timer = win.setInterval(tick, config.tickMs);
    tick();
  }
  function stop() {
    if (!running) return;
    running = false;
    generation++;
    win.clearInterval(timer);
    win.clearTimeout(retry);
    retry = 0;
    controller?.abort();
    controller = null;
    inFlight = false;
    off.splice(0).forEach((fn) => fn());
    response?.destroy();
    response = null;
    events = [];
    dirty = false;
    lastSent = "";
  }
  return {
    start,
    stop,
    undo,
    keep: remember,
    tick,
    ingest,
    snapshot: () => ({
      running,
      identity: id,
      states: { ...states },
      scores: { ...scores },
      offline,
      applied: response?.active || {},
      sampleCount: events.length,
      evaluatedStates: lastSent ? JSON.parse(lastSent) : null,
      evaluatedAt: lastEval,
      machines: structuredClone(machines),
    }),
  };
}
export async function startV2() {
  if (window.LiftL3V2) return window.LiftL3V2;
  const connectionNode = document.getElementById("lift-l3-config");
  try {
    const connection = connectionNode
      ? JSON.parse(connectionNode.textContent)
      : await (await fetch("/config.json", { cache: "no-store" })).json();
    const res = await fetch(new URL("./l3-config.json", import.meta.url));
    if (!res.ok) return;
    const config = await res.json();
    const balancer = createBalancer({ config, connection });
    window.LiftL3V2 = balancer;
    balancer.start();
    return balancer;
  } catch {
    if (document.documentElement.hasAttribute("data-lift-l3-edge"))
      for (const name of [...document.documentElement.attributes].map(
        (a) => a.name,
      ))
        if (name.startsWith("data-lift-l3-"))
          document.documentElement.removeAttribute(name);
    return null;
  }
}
if (typeof window !== "undefined" && !window.__LIFT_L3_V2_NO_AUTO__) {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", () => void startV2(), {
      once: true,
    });
  else void startV2();
}
