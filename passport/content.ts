import { collectDom } from "../fixer/dom.ts";
import { fallbackOps } from "../fixer/rules.ts";
import config from "../fixer/config.json" with { type: "json" };
import { applyPatchSpec } from "../runtime/runtime.js";
import { readingAid } from "./plain-language.ts";
import { createResponses, extractSummary } from "../runtime/l3-responses.js";
import { preferences, sessionTraits } from "./preferences.ts";
import axe from "axe-core";
import type { ScanSnapshot, FixerConfig } from "../fixer/types.ts";
declare const chrome: any;
let message = "Passport is starting.";
let rollback: (() => void) | undefined;
chrome.runtime.onMessage.addListener((req: any, _sender: any, reply: any) => {
  if (req.type === "lift-passport-status") reply({ message });
});
async function start() {
  const p = preferences(
    (await chrome.storage.local.get("preferences")).preferences,
  );
  if (!p.enabled) {
    message = "Passport is disabled. Original page retained.";
    return;
  }
  // Respect MAIN-world script policy too: don't exploit isolated-world CSP exemption to bypass the site.
  const scriptAllowed = (
    await chrome.runtime.sendMessage({ type: "lift-passport-probe" })
  ).allowed;
  if (!scriptAllowed) {
    message =
      "Site CSP blocked packaged script injection. No repairs applied; original page retained.";
    return;
  }
  // Honour the site's stylesheet policy. Do not work around a CSP rejection with a privileged CSS API.
  const canary = document.createElement("span"),
    style = document.createElement("style");
  const id = "lift-passport-" + crypto.randomUUID();
  canary.id = id;
  canary.hidden = true;
  style.textContent = `#${id}{--lift-passport-allowed:yes}`;
  document.head.append(style);
  document.body.append(canary);
  const allowed =
    getComputedStyle(canary)
      .getPropertyValue("--lift-passport-allowed")
      .trim() === "yes";
  style.remove();
  canary.remove();
  if (!allowed) {
    message =
      "Site CSP blocked Passport styling. No repairs applied; original page retained.";
    return;
  }
  const before = await axe.run(document, {
    elementRef: true,
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
  });
  const dom = collectDom(config as FixerConfig);
  const scan = {
    ...dom,
    findings: [],
    tasks: {},
    tree: "",
    axeIncomplete: before.incomplete.length,
  } as unknown as ScanSnapshot;
  const generated = fallbackOps(scan, config as FixerConfig);
  const ops: typeof generated.ops = [];
  for (const op of generated.ops.slice(0, config.maxPatches)) {
    const trial = applyPatchSpec({
      id: "passport-trial",
      version: 0,
      ops: [...ops, op],
    });
    if (trial.ok) {
      ops.push(op);
      trial.undo?.();
    }
  }
  const spec = {
    id: "passport-" + crypto.randomUUID().slice(0, 8),
    version: 0,
    ops,
  };
  const applied = applyPatchSpec(spec);
  if (applied.ok) rollback = applied.undo;
  const after = await axe.run(document, {
    elementRef: true,
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
  });
  // axe selectors may change after attribute repairs. Compare actual node identity, not selector spelling.
  const nodeIds = new WeakMap<Element, number>();
  let nextId = 0;
  const key = (rule: string, node: any) => {
    const element = node.element;
    if (element instanceof Element) {
      if (!nodeIds.has(element)) nodeIds.set(element, ++nextId);
      return rule + "|node:" + nodeIds.get(element);
    }
    return rule + "|" + node.target.join("|");
  };
  const keys = new Set(
    before.violations.flatMap((v) => v.nodes.map((n) => key(v.id, n))),
  );
  if (
    !applied.ok ||
    after.violations.some((v) => v.nodes.some((n) => !keys.has(key(v.id, n))))
  ) {
    applied.undo?.();
    message =
      "Safety gate rejected repairs: " +
      (applied.ok
        ? after.violations
            .filter((v) => v.nodes.some((n) => !keys.has(key(v.id, n))))
            .map((v) => v.id)
            .join(", ")
        : applied.error) +
      ". Original page retained.";
    return;
  }
  let stopped = false;
  const extra = document.createElement("style");
  // User-requested presentation, separate from machine-generated repairs. Reversible with one Undo.
  extra.textContent = [
    p.largerText
      ? "html{font-size:125%!important} :is(p,li,input,textarea,select,button){font-size:max(1rem,18px)!important}"
      : "",
    p.focusBoost
      ? ":focus-visible{outline:3px solid #a04a00!important;outline-offset:3px!important;box-shadow:0 0 0 6px white!important}"
      : "",
    p.contrast !== "original"
      ? `:is(body,main,article,section,p,li,h1,h2,h3,header,footer,nav,label){color:${p.contrast === "high" ? "#111111" : "#293b36"}!important;background-color:${p.contrast === "high" ? "#ffffff" : "#f2eee3"}!important}`
      : "",
  ].join("\n");
  document.head.append(extra);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    extra.remove();
    responses.destroy();
    applied.undo?.();
    message = "Passport undone for this page. Refresh to reapply.";
  };
  const responses = createResponses(document, {
    undo: stop,
    uiPlacement: "append",
    uiHost: document.body,
    allowContentHiding: false,
    keep: () => {
      message = "Your preferences are already saved on this device.";
    },
  });
  // Shared rules may use positional fallback paths. Keep extension UI after site content.
  const banner = document.getElementById("lift-l3-banner");
  if (banner) document.body.append(banner);
  rollback = stop;
  responses.apply({
    overload: p.reducedMotion,
    motor_difficulty: p.largerTargets,
    reading_difficulty: p.readingSupport || p.plainLanguage,
  });
  // Add an explicit local plain-language aid; extraction does not pretend to rewrite complex prose.
  if (p.plainLanguage) {
    const aid = document.createElement("p");
    aid.setAttribute("data-lift-l3-ui", "");
    aid.textContent =
      "Local plain-language aid (source excerpt + vocabulary substitutions; verify against the original): " +
      readingAid(extractSummary(document));
    document.getElementById("lift-l3-banner")?.append(aid);
  }
  const preferenceGate = await axe.run(document, {
    elementRef: true,
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
  });
  if (
    preferenceGate.violations.some((v) =>
      v.nodes.some((n) => !keys.has(key(v.id, n))),
    )
  ) {
    stop();
    message =
      "Presentation safety gate rejected adaptations: " +
      preferenceGate.violations
        .filter((v) => v.nodes.some((n) => !keys.has(key(v.id, n))))
        .map(
          (v) => v.id + ":" + v.nodes.map((n) => n.target.join("|")).join("; "),
        )
        .join(", ") +
      ". Original page retained.";
    return;
  }
  const undo = document.createElement("button");
  undo.type = "button";
  undo.textContent = "Undo Passport for this page";
  undo.addEventListener("click", () => {
    stop();
    undo.remove();
  });
  undo.setAttribute("data-lift-l3-ui", "");
  document.body.append(undo);
  message = `Passport active: ${applied.ops.filter((o: any) => o.status === "applied").length} guarded operations; ${generated.pending.length} unresolved suggestions. Session sharing ${p.shareSessionTraits ? "enabled" : "off"}.`;
  // The opt-in bridge executes packaged code in MAIN world only when a Lift site exposes the explicit proxy contract.
  if (
    p.shareSessionTraits &&
    document.querySelector('meta[name="lift-passport-proxy"],#lift-l3-config')
  ) {
    const bridge = document.createElement("script");
    bridge.type = "module";
    bridge.src = chrome.runtime.getURL("bridge.js");
    bridge.onload = () => {
      window.postMessage(
        { type: "lift-passport-traits", traits: sessionTraits(p) },
        location.origin,
      );
      bridge.remove();
    };
    bridge.onerror = () => {
      message += " CSP blocked session bridge; no traits sent.";
      bridge.remove();
    };
    document.head.append(bridge);
  }
  window.addEventListener("pagehide", stop, { once: true });
}
start().catch(() => {
  try {
    rollback?.();
  } catch {}
  message =
    "Passport could not complete its safety gate; no success claimed. Refresh for original page.";
});
