import { preferredLanguage } from "../runtime/language.js";
import { collectDom } from "../fixer/dom.ts";
import { fallbackOps, limitRepairOps } from "../fixer/rules.ts";
import config from "../fixer/config.json" with { type: "json" };
import { applyPatchSpec } from "../runtime/runtime.js";
import { applyPresentation } from "./presentation.ts";
import { readingAid } from "./plain-language.ts";
import {
  createResponses,
  extractSummary,
  speakText,
} from "../runtime/l3-responses.js";
import {
  ERROR_TEXT,
  type AskRequest,
  type AskResult,
} from "./ask-core.ts";
import { openAskImage } from "./ask-image.ts";
import { openQuickPanel } from "./quick-panel.ts";
import { preferences, sessionTraits } from "./preferences.ts";
import axe from "axe-core";
import type { ScanSnapshot, FixerConfig } from "../fixer/types.ts";
declare const chrome: any;
let message = "Passport is starting.";
let rollback: (() => void) | undefined;
// The response controller the Alt+L panel drives. Passport's own controller replaces it when it runs.
let shared: ReturnType<typeof createResponses> | undefined;
function sharedResponses() {
  shared ??= createResponses(document, {
    undo: () => {
      shared?.destroy();
      shared = undefined;
    },
    uiPlacement: "append",
    uiHost: document.body,
    allowContentHiding: false,
  });
  return shared;
}
chrome.runtime.onMessage.addListener((req: any, _sender: any, reply: any) => {
  if (req.type === "lift-passport-status") reply({ message });
});
// "Ask this image" and the Alt+L panel. Each is idempotent, so the browser command path and
// the page keydown path can both fire without opening anything twice.
function sendToWorker(request: AskRequest): Promise<AskResult> {
  return chrome.runtime
    .sendMessage(request)
    .catch(() => ({ ok: false, code: "bad-request", error: ERROR_TEXT["bad-request"] }));
}
function openAsk() {
  openAskImage({ doc: document, send: sendToWorker, speak: (t) => speakText(window, t) });
}
function openPanel() {
  openQuickPanel({
    doc: document,
    active: () => shared?.active ?? {},
    apply: (states) => sharedResponses().apply(states),
    speakSummary: () => speakText(window, extractSummary(document), document.documentElement.lang || "und"),
  });
}
function runCommand(command: string) {
  if (document.querySelector("[data-lift-passport-ui]")) return;
  if (command === "ask-image") openAsk();
  if (command === "quick-panel") openPanel();
}
chrome.runtime.onMessage.addListener((req: any) => {
  if (req.type === "lift-passport-command") runCommand(req.command);
});
window.addEventListener(
  "keydown",
  (event) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    if (event.code === "KeyI" || event.code === "KeyL") {
      event.preventDefault();
      runCommand(event.code === "KeyI" ? "ask-image" : "quick-panel");
    }
  },
  true,
);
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
  const originalWidth = document.documentElement.scrollWidth;
  const before = await axe.run(document, {
    elementRef: true,
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
  });
  const findings = before.violations.flatMap(v => v.nodes.map(n => ({ rule: v.id, selector: n.target.map(String).join(" >>> "), source: "axe" as const, help: v.help, groups: [] })));
  const dom = collectDom({ ...config, findings });
  const scan = {
    ...dom,
    findings,
    tasks: {},
    tree: "",
    axeIncomplete: before.incomplete.length,
  } as unknown as ScanSnapshot;
  const generated = fallbackOps(scan, config as FixerConfig);
  const ops: typeof generated.ops = [];
  for (const op of limitRepairOps(generated.ops, config.maxPatches, generated.pending)) {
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
    p.contrast !== "original"
      ? `:is(body,main,article,section,p,li,h1,h2,h3,header,footer,nav,label){color:${p.contrast === "high" ? "#111111" : "#293b36"}!important;background-color:${p.contrast === "high" ? "#ffffff" : "#f2eee3"}!important}`
      : "",
  ].join("\n");
  document.head.append(extra);
  let presentation: ReturnType<typeof applyPresentation> | undefined;
  let undoButton: HTMLButtonElement | undefined;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.removeEventListener("pagehide", stop);
    presentation?.undo();
    undoButton?.remove();
    extra.remove();
    responses.destroy();
    if (shared === responses) shared = undefined;
    applied.undo?.();
    message = "Passport undone for this page. Refresh to reapply.";
  };
  // Passport owns the page's response controller while it is active.
  shared?.destroy();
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
  shared = responses;
  rollback = stop;
  responses.apply({
    overload: p.reducedMotion,
    motor_difficulty: p.largerTargets,
    reading_difficulty: p.readingSupport || p.plainLanguage,
  });
  // Add an explicit local plain-language aid; extraction does not pretend to rewrite complex prose.
  if (p.plainLanguage && preferredLanguage(document.documentElement.lang, []) === "en" && preferredLanguage(p.preferredLanguage) === "en") {
    const aid = document.createElement("p");
    aid.setAttribute("data-lift-l3-ui", "");
    aid.textContent =
      "Local plain-language aid (source excerpt + vocabulary substitutions; verify against the original): " +
      readingAid(extractSummary(document));
    document.getElementById("lift-l3-banner")?.append(aid);
  }
  presentation = applyPresentation(document, p);
  const preferenceGate = await axe.run(document, {
    elementRef: true,
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
  });
  const overflowed =
    document.documentElement.scrollWidth >
    Math.max(innerWidth, originalWidth) + 1;
  const newRules = preferenceGate.violations.filter((v) =>
    v.nodes.some((n) => !keys.has(key(v.id, n))),
  );
  if (overflowed || newRules.length) {
    stop();
    message =
      "Presentation safety gate rejected adaptations: " +
      [
        ...(overflowed
          ? ["New horizontal overflow; original layout restored"]
          : []),
        ...newRules.map(
          (v) => v.id + ":" + v.nodes.map((n) => n.target.join("|")).join("; "),
        ),
      ].join(", ") +
      ". Original page retained.";
    return;
  }
  const undo = document.createElement("button");
  undoButton = undo;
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
function failed() {
  try {
    rollback?.();
  } catch {}
  message =
    "Passport could not complete its safety gate; no success claimed. Refresh for original page.";
}
let queue = Promise.resolve();
function schedule() {
  queue = queue
    .then(async () => {
      rollback?.();
      rollback = undefined;
      await start();
    })
    .catch(failed);
}
chrome.storage.onChanged.addListener((changes: any, area: string) => {
  if (area === "local" && changes.preferences) schedule();
});
schedule();
