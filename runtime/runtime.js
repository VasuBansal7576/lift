/**
 * Declarative patch runtime. Fail-open: invalid specs and thrown/missed ops leave the page as it was.
 * Validation lives in ./patch-rules.js (shared with the TypeScript wrapper).
 */

import "./activation-observer.js";

import {
  contrastRatio,
  cssColorToRgb,
  serializeSelectorForQuery,
} from "./css-typed.js";
import {
  attributeWouldHideInteractive,
  CSS_MATCH_LIMIT,
  cssKey,
  elementForbiddenAsTextOrTagHost,
  elementHasElementChildren,
  elementHasInteractiveDescendant,
  elementHasVoidOrControlDescendant,
  elementIsPageContainer,
  elementOrAncestorInteractive,
  GUARD_MAX_WAIT_MS,
  hashKey,
  INTERACTIVE_ROLES,
  isFormControl,
  isInteractiveElement,
  isNativeInteractiveHost,
  isLabelableTextControl,
  isSafeInsertHtml,
  LANDMARK_ROLES,
  localTagName,
  mountKeyFor,
  parsePatchSpec,
  hasBlockPromoteChild,
  isContentEditableHost,
  promoteHostAllowed,
  roleAllowedOnElement,
  redundantControlImage,
  sanitizeInsertHtml,
  STRUCTURAL_ROLES,
  WATCH_NODE_CAP,
} from "./patch-rules.js";

export {
  isAllowedAttributeName,
  isSafeAttributeValue,
  isSafeHref,
  isSafeInsertHtml,
  isSafeMountId,
  parsePatchSpec,
} from "./patch-rules.js";

export function validatePatchSpec(input) {
  return parsePatchSpec(input);
}


const hostClickedAt = new WeakMap();
const hostClickGates = new WeakMap();
const liftStyleNodes = new WeakSet();
const pageVerdicts = new WeakMap();
let keySeq = 0;
let keyInFlight = false;
let lastKeyTarget = null;
let clickDuringKeyDispatch = null;
let synthesizingClick = false;
let keyWatchCleanup = null;
let cssomGen = 0;
let mutationSeq = 0;
let lastFailNode = null;
let sampleRoundRobin = 0;
const runtimeStats = {
  undos: 0,
  attributions: 0,
  ticksRan: 0,
  ticksSkipped: 0,
  tickMsMax: 0,
  lastAttributions: [],
};

// The standalone observer starts before origin scripts when deployed at document_start.
// Keep the lifecycle hook for the runtime's existing guard lifecycle.
function installClickWatch() {}

installClickWatch();

function markHostClicked(el) {
  if (!el || el.nodeType !== 1) return;
  hostClickedAt.set(el, keySeq);
  if (synthesizingClick) return;
  const ev = typeof window !== "undefined" ? window.event : null;
  if (ev && (ev.type === "keydown" || ev.type === "keyup")) {
    clickDuringKeyDispatch = el;
  }
}

function hostClickedThisKey(el) {
  return Boolean(el && (hostClickedAt.get(el) === keySeq || clickDuringKeyDispatch === el));
}

function clearKeyInFlight() {
  keyInFlight = false;
  lastKeyTarget = null;
  clickDuringKeyDispatch = null;
  synthesizingClick = false;
}

function isLiftStyleTarget(target) {
  if (!target || target.nodeType !== 1) return false;
  if (liftStyleNodes.has(target)) return true;
  return typeof target.getAttribute === "function" && target.getAttribute("data-lift-css") === "1";
}

function ensureKeyWatch() {
  if (keyWatchCleanup) return;
  let lastKeyEvent = null;
  const onKey = (event) => {
    if (event.type === "keydown" && !event.repeat) {
      if (event !== lastKeyEvent) {
        lastKeyEvent = event;
        keySeq += 1;
        keyInFlight = true;
        lastKeyTarget = event.target || null;
      }
    }
    if (event.type === "keyup") {
      queueMicrotask(() => {
        keyInFlight = false;
      });
    }
  };
  const onClear = () => {
    clearKeyInFlight();
  };
  const onVis = () => {
    if (typeof document !== "undefined" && document.hidden) clearKeyInFlight();
  };
  const add = (target) => {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener("keydown", onKey, true);
    target.addEventListener("keyup", onKey, true);
  };
  if (typeof window !== "undefined") {
    add(window);
    window.addEventListener("blur", onClear, true);
    window.addEventListener("pointerdown", onClear, true);
  }
  if (typeof document !== "undefined") {
    add(document);
    document.addEventListener("visibilitychange", onVis);
  }
  keyWatchCleanup = () => {
    const remove = (target) => {
      if (!target || typeof target.removeEventListener !== "function") return;
      target.removeEventListener("keydown", onKey, true);
      target.removeEventListener("keyup", onKey, true);
    };
    if (typeof window !== "undefined") {
      remove(window);
      window.removeEventListener("blur", onClear, true);
      window.removeEventListener("pointerdown", onClear, true);
    }
    if (typeof document !== "undefined") {
      remove(document);
      document.removeEventListener("visibilitychange", onVis);
    }
    keyWatchCleanup = null;
    clearKeyInFlight();
  };
}

function releaseKeyWatch() {
  if (keyWatchCleanup) keyWatchCleanup();
}

ensureKeyWatch();

function releaseHostClickGate(el) {
  const gate = hostClickGates.get(el);
  if (!gate) return;
  gate.count -= 1;
  if (gate.count > 0) return;
  hostClickGates.delete(el);
  const desc = Object.getOwnPropertyDescriptor(el, "click");
  if (!desc || desc.value !== gate.wrapped) return;
  try {
    if (gate.previous) Object.defineProperty(el, "click", gate.previous);
    else delete el.click;
  } catch {
    try {
      delete el.click;
    } catch {
      /* ignore */
    }
  }
}

function installHostClickGate(el) {
  if (!(el instanceof HTMLElement) || typeof HTMLElement === "undefined") return () => {};
  const protoClick = HTMLElement.prototype.click;
  if (typeof protoClick !== "function") return () => {};
  const existing = hostClickGates.get(el);
  if (existing) {
    existing.count += 1;
    return () => releaseHostClickGate(el);
  }
  const previous = Object.getOwnPropertyDescriptor(el, "click");
  let prevFn = protoClick;
  if (previous && typeof previous.value === "function") prevFn = previous.value;
  const wrapped = function liftHostClick(...args) {
    markHostClicked(el);
    return prevFn.apply(this, args);
  };
  try {
    Object.defineProperty(el, "click", {
      configurable: true,
      enumerable: previous ? previous.enumerable : false,
      writable: previous ? previous.writable !== false : true,
      value: wrapped,
    });
  } catch {
    return () => {};
  }
  hostClickGates.set(el, { count: 1, previous, wrapped });
  return () => releaseHostClickGate(el);
}

function docOf(root) {
  return root.nodeType === 9 ? root : root.ownerDocument;
}

function queryOne(root, selector) {
  try {
    return { el: root.querySelector(selector) };
  } catch {
    return { error: "invalid selector" };
  }
}

function miss(index, selector, extra) {
  const suffix = extra ? `: ${extra}` : "";
  return {
    status: "miss",
    error: `ops[${index}] selector did not match: ${selector}${suffix}`,
  };
}

function applied(undo, redo) {
  return { status: "applied", undo, redo: redo || null };
}

function noop() {
  return { status: "noop" };
}

function resolveForTarget(root, id) {
  const doc = docOf(root);
  if (!id || typeof id !== "string") return null;
  try {
    return doc.getElementById(id) || root.querySelector?.(`#${CSS.escape ? CSS.escape(id) : id}`);
  } catch {
    return null;
  }
}

function idsResolveToNamedElements(root, value) {
  const ids = String(value)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (ids.length === 0) return false;
  for (const id of ids) {
    const el = resolveForTarget(root, id);
    if (!el || !(el.textContent || "").trim()) return false;
    if (!isRenderedVisible(el) || isAriaHiddenChain(el)) return false;
  }
  return true;
}

function safeMainContainer(el) {
  const doc = el.ownerDocument;
  const mains = [...doc.querySelectorAll('main,[role="main"]')];
  return el.localName === "div" && (!el.hasAttribute("role") || el.getAttribute("role") === "main") &&
    mains.every(n => n === el) && doc.querySelectorAll("h1").length === 1 &&
    el.querySelector("h1") && !el.closest("header,footer,nav,aside") &&
    !el.querySelector("header,footer,nav,aside") &&
    (el.textContent || "").trim().length > (doc.body.textContent || "").trim().length / 2;
}

function applySetAttribute(root, op, index) {
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const el = found.el;
  if (!(el instanceof Element)) return miss(index, op.selector);
  const attrName = op.name.toLowerCase();
  // Metadata-only exceptions: no structural, scripting or control-state mutation.
  const metadata =
    (attrName === "role" && op.value === "main" && safeMainContainer(el)) ||
    (!["head", "script", "style", "title", "meta", "link", "base", "template"].includes(localTagName(el)) &&
      attrName === "lang" &&
      /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(op.value)) ||
    (["input", "select", "textarea"].includes(localTagName(el)) &&
      ["aria-label", "aria-labelledby"].includes(attrName));
  if (
    (elementForbiddenAsTextOrTagHost(el) || elementIsPageContainer(el)) &&
    !metadata
  ) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (attrName === "role" && op.value === "main" && !safeMainContainer(el))
    return { status: "miss", error: `ops[${index}] ambiguous main content` };
  if (attrName === "aria-hidden" && (op.value !== "false" ||
      !isNativeInteractiveHost(el) || el.tabIndex < 0 || el.disabled ||
      el.closest("[hidden],[inert]") || el.parentElement?.closest('[aria-hidden="true"]') ||
      getComputedStyle(el).visibility === "hidden" || !el.getClientRects().length))
    return { status: "miss", error: `ops[${index}] visible focusable control required` };
  if (attrName === "alt" && op.value === "" && el.getAttribute("alt")?.trim()) {
    if (!redundantControlImage(el, el.getAttribute("alt")))
      return { status: "miss", error: `ops[${index}] alt is not duplicate visible same-control text` };
  }
  if (attrName.startsWith("data-lift-")) {
    return { status: "miss", error: `ops[${index}] disallowed attribute` };
  }
  if (attrName === "class" || attrName === "type" || attrName === "for") {
    return { status: "miss", error: `ops[${index}] disallowed attribute` };
  }
  if (attributeWouldHideInteractive(op.name, op.value, el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (attrName === "aria-labelledby" || attrName === "aria-describedby") {
    if (!idsResolveToNamedElements(root, op.value)) {
      return { status: "miss", error: `ops[${index}] target is not allowlisted` };
    }
  }
  if (attrName === "role" && INTERACTIVE_ROLES.has(op.value) &&
      !isNativeInteractiveHost(el) && el.getAttribute("role") !== op.value &&
      el.getAttribute("data-lift-promoted") !== op.value)
    return { status: "miss", error: `ops[${index}] use atomic named activation promotion` };
  if ((attrName === "tabindex" && op.value === "0") ||
      (attrName === "role" && INTERACTIVE_ROLES.has(op.value))) {
    if (!isNativeInteractiveHost(el) && !safeKeyboardHost(el))
      return { status: "miss", error: `ops[${index}] named activation handler required` };
  }
  if (attrName === "role" && !roleAllowedOnElement(el, op.value)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (
    (attrName === "aria-label" || attrName === "aria-labelledby") &&
    !labelInNameHolds(el, proposedAccessibleName(root, el, attrName, op.value))
  ) {
    return { status: "miss", error: `ops[${index}] name does not contain visible text` };
  }
  if (el.getAttribute(op.name) === op.value) return noop();
  const had = el.hasAttribute(op.name);
  const prev = el.getAttribute(op.name);
  const keyboardChange = !isNativeInteractiveHost(el) && (attrName === "tabindex" && op.value === "0" || attrName === "role" && INTERACTIVE_ROLES.has(op.value));
  const previousMark = el.getAttribute("data-lift-keyboard");
  el.setAttribute(op.name, op.value);
  if (keyboardChange) el.setAttribute("data-lift-keyboard", "1");
  return applied(
    () => {
      if (keyboardChange && previousMark === null) el.removeAttribute("data-lift-keyboard");
      else if (keyboardChange) el.setAttribute("data-lift-keyboard", previousMark);
      if (!had) el.removeAttribute(op.name);
      else el.setAttribute(op.name, prev ?? "");
    },
    () => {
      el.setAttribute(op.name, op.value);
      if (keyboardChange) el.setAttribute("data-lift-keyboard", "1");
    },
  );
}

function applySetText(root, op, index) {
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const el = found.el;
  if (!(el instanceof Element)) return miss(index, op.selector);
  if (elementForbiddenAsTextOrTagHost(el) || elementIsPageContainer(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (elementHasElementChildren(el) || elementHasVoidOrControlDescendant(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (op.text.trim().length < 1) {
    return { status: "miss", error: `ops[${index}] text required` };
  }
  if (isInteractiveElement(el)) {
    if ((el.textContent || "") === op.text) return noop();
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  const prevChildren = [...el.childNodes];
  if (el.textContent === op.text) return noop();
  el.textContent = op.text;
  return applied(
    () => {
      el.replaceChildren(...prevChildren);
    },
    () => {
      el.textContent = op.text;
    },
  );
}

function parseComputedRgb(css) {
  if (typeof css !== "string" || css.length === 0) return null;
  const trimmed = css.trim().toLowerCase();
  if (trimmed === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  const rgba =
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(trimmed);
  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  const rgb = cssColorToRgb(trimmed);
  return rgb ? { rgb, alpha: 1 } : null;
}

let backstopsPaused = false;
const pendingBackstops = [];
const guardFlushers = [];
const TEXT_DESCENDANT_CAP = 500;
const GUARD_CONTRAST_SAMPLE = 200;
const SIZE_GROWING_PROPS = new Set([
  "font-size",
  "padding",
  "line-height",
  "margin",
  "letter-spacing",
  "word-spacing",
  "min-height",
  "min-width",
  "border-width",
]);

function backgroundUnknown(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    const style = getComputedStyle(node);
    const img = String(style.backgroundImage || node.style?.backgroundImage || "")
      .trim()
      .toLowerCase();
    if (img && img !== "none") return true;
    const parsed =
      parseComputedRgb(style.backgroundColor) || parseComputedRgb(node.style?.backgroundColor || "");
    if (parsed && parsed.alpha > 0 && parsed.alpha < 0.99) return true;
    const opacityRaw = String(style.opacity || "").trim();
    if (opacityRaw !== "") {
      const opacity = Number(opacityRaw);
      if (Number.isFinite(opacity) && opacity < 1) return true;
    }
    const inlineOpacityRaw = String(node.style?.opacity || "").trim();
    if (inlineOpacityRaw !== "") {
      const inlineOpacity = Number(inlineOpacityRaw);
      if (Number.isFinite(inlineOpacity) && inlineOpacity < 1) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function effectiveBackgroundRgb(el) {
  if (backgroundUnknown(el)) return null;
  let node = el;
  while (node && node.nodeType === 1) {
    const parsed = parseComputedRgb(getComputedStyle(node).backgroundColor);
    if (parsed && parsed.alpha >= 0.99) return parsed.rgb;
    node = node.parentElement;
  }
  return [255, 255, 255];
}

function largeTextThreshold(el) {
  const style = getComputedStyle(el);
  const px = Number.parseFloat(style.fontSize);
  const weight = style.fontWeight;
  const bold = weight === "bold" || Number(weight) >= 700;
  if (Number.isFinite(px) && px >= 24) return 3;
  if (Number.isFinite(px) && px >= 18.66 && bold) return 3;
  return 4.5;
}

function isTextBearing(el) {
  if (!el || !el.childNodes) return false;
  for (const node of el.childNodes) {
    if (node.nodeType === 3 && String(node.textContent || "").trim()) return true;
  }
  return false;
}

function checkNodeContrast(el, minRatio) {
  const fg = parseComputedRgb(getComputedStyle(el).color);
  if (!fg || fg.alpha < 0.99) return null;
  const bg = effectiveBackgroundRgb(el);
  if (!bg) return "background is not allowlisted";
  const min = minRatio ?? largeTextThreshold(el);
  if (contrastRatio(fg.rgb, bg) < min) return "contrast is not allowlisted";
  return null;
}

function colorValueFromRule(rule, property) {
  const decl = (rule.declarations || []).find((d) => d.property === property);
  return decl ? cssColorToRgb(decl.value) : null;
}

function hostOrAncestorIsOutOfFlow(el) {
  return Boolean(outOfFlowAncestor(el));
}

function outOfFlowAncestor(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    const pos = String(getComputedStyle(node).position || "").toLowerCase();
    if (pos === "fixed" || pos === "sticky" || pos === "absolute") return node;
    node = node.parentElement;
  }
  return null;
}

function isInlineControl(el) {
  const tag = localTagName(el);
  if (tag === "a" || tag === "button") return true;
  const display = String(getComputedStyle(el).display || "").toLowerCase();
  return display === "inline" || display === "inline-block" || display === "inline-flex";
}

function isHitTargetOnlyDecls(decls) {
  let hit = false;
  for (const d of decls || []) {
    if (!SIZE_GROWING_PROPS.has(d.property)) continue;
    if (d.property !== "min-height" && d.property !== "min-width") return false;
    hit = true;
  }
  return hit;
}

function ancestorGrewPast(el, beforeRects, px) {
  const anc = outOfFlowAncestor(el);
  if (!anc) return false;
  if (anc === el) return false;
  const before = beforeRects && beforeRects.get(anc);
  if (!before) return true;
  const after = cachedRect(anc);
  return Math.abs(after.width - before.width) > px || Math.abs(after.height - before.height) > px;
}

function rectInside(inner, outer, tol) {
  if (!inner || !outer) return false;
  return (
    inner.left >= outer.left - tol &&
    inner.top >= outer.top - tol &&
    inner.right <= outer.right + tol &&
    inner.bottom <= outer.bottom + tol
  );
}

function hostStaysInsideAncestor(el) {
  const anc = outOfFlowAncestor(el);
  if (!anc) return true;
  return rectInside(cachedRect(el), cachedRect(anc), 1);
}

function decorationIncludesLineThrough(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    const tag = localTagName(node);
    if (tag === "del" || tag === "s" || tag === "strike") return true;
    const deco = `${getComputedStyle(node).textDecorationLine || ""} ${
      getComputedStyle(node).textDecoration || ""
    }`;
    if (/\bline-through\b/i.test(deco)) return true;
    node = node.parentElement;
  }
  return false;
}

function pxFromDeclOrStyle(decls, property, styleValue) {
  const decl = (decls || []).find((d) => d.property === property);
  if (decl) {
    const n = Number.parseFloat(decl.value);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number.parseFloat(styleValue || "0");
  return Number.isFinite(n) ? n : 0;
}

function outlineBudgetExceeded(decls) {
  const width = pxFromDeclOrStyle(decls, "outline-width", "0");
  const offset = pxFromDeclOrStyle(decls, "outline-offset", "0");
  return width + offset > 4;
}

function hostHasFixedHeightAndHiddenOverflow(el) {
  const style = getComputedStyle(el);
  const overflow = String(style.overflow || "").toLowerCase();
  const clips = overflow === "hidden" || overflow === "clip";
  if (!clips) return false;
  const height = String(style.height || "");
  if (!height || height === "auto" || height === "0px") return false;
  const px = Number.parseFloat(height);
  return Number.isFinite(px) && px > 0;
}

function sampleMatchesForGuard(matches, records) {
  const list = [...matches];
  if (list.length <= GUARD_CONTRAST_SAMPLE) return list;
  const touched = elementsTouchedByRecords(list, records);
  const out = [];
  const seen = new Set();
  for (const el of touched) {
    if (out.length >= GUARD_CONTRAST_SAMPLE) break;
    if (seen.has(el)) continue;
    seen.add(el);
    out.push(el);
  }
  const start = list.length ? sampleRoundRobin % list.length : 0;
  sampleRoundRobin = list.length ? (start + GUARD_CONTRAST_SAMPLE) % list.length : 0;
  for (let i = 0; i < list.length && out.length < GUARD_CONTRAST_SAMPLE; i += 1) {
    const el = list[(start + i) % list.length];
    if (seen.has(el)) continue;
    seen.add(el);
    out.push(el);
  }
  return out;
}

function elementsTouchedByRecords(elements, records) {
  if (!records || records.length === 0) return [];
  const want = new Set(elements);
  const touched = [];
  const seen = new Set();
  const consider = (node) => {
    if (!node || node.nodeType !== 1 || seen.has(node) || !want.has(node)) return;
    seen.add(node);
    touched.push(node);
  };
  for (const rec of records) {
    const nodes = [];
    if (rec.target && rec.target.nodeType === 1) nodes.push(rec.target);
    for (const node of rec.addedNodes || []) {
      if (node && node.nodeType === 1) nodes.push(node);
    }
    for (const node of nodes) {
      let cur = node;
      while (cur && cur.nodeType === 1) {
        consider(cur);
        cur = cur.parentElement;
      }
      if (typeof node.querySelectorAll !== "function") continue;
      for (const child of node.querySelectorAll("*")) consider(child);
    }
  }
  return touched;
}

function cssMatchesViolateHostsOrContrast(root, op, mode, beforeRects, records, opts) {
  const scope = "querySelectorAll" in root ? root : docOf(root);
  const guard = mode === "guard";
  const skipBy = opts && opts.skipBy;
  const onlyNode = opts && opts.onlyNode;
  const take = (node, err) => {
    if (skipBy && node && skipBy.get(node)?.has(err)) return null;
    lastFailNode = node;
    return err;
  };
  for (const rule of op.rules || []) {
    let matches;
    try {
      matches = scope.querySelectorAll(serializeSelectorForQuery(rule.selector));
    } catch {
      return "invalid selector";
    }
    if (matches.length === 0) {
      if (guard) continue;
      return "selector matched nothing";
    }
    if (matches.length > CSS_MATCH_LIMIT && !guard) {
      return "too many matches";
    }
    const decls = rule.declarations || [];
    const changesPaint = decls.some(
      (d) => d.property === "color" || d.property === "background-color",
    );
    const grows = decls.some((d) => SIZE_GROWING_PROPS.has(d.property));
    const hitOnly = isHitTargetOnlyDecls(decls);
    const setsUnderline = decls.some(
      (d) => d.property === "text-decoration-line" && String(d.value) === "underline",
    );
    const outlineColor = colorValueFromRule(rule, "outline-color");
    const borderColor = colorValueFromRule(rule, "border-color");
    const isState = Boolean(rule.selector && rule.selector.state);
    const checkList = guard ? sampleMatchesForGuard(matches, records) : [...matches];
    for (const el of checkList) {
      if (onlyNode && el !== onlyNode && !(el.contains && el.contains(onlyNode))) continue;
      const runHost = !onlyNode || el === onlyNode;
      if (runHost && (elementIsPageContainer(el) || elementForbiddenAsTextOrTagHost(el))) {
        const e = take(el, "target is not allowlisted");
        if (e) return e;
      }
      if (runHost && grows && hostHasFixedHeightAndHiddenOverflow(el)) {
        const e = take(el, "size change is not allowlisted");
        if (e) return e;
      }
      if (runHost && grows && hostOrAncestorIsOutOfFlow(el)) {
        const allowHit =
          hitOnly &&
          isInlineControl(el) &&
          (guard || !beforeRects || !ancestorGrewPast(el, beforeRects, 8)) &&
          hostStaysInsideAncestor(el);
        if (!allowHit) {
          const e = take(el, "size change is not allowlisted");
          if (e) return e;
        }
      }
      if (runHost && setsUnderline && decorationIncludesLineThrough(el)) {
        const e = take(el, "text-decoration is not allowlisted");
        if (e) return e;
      }
      if (runHost && outlineBudgetExceeded(decls)) {
        const e = take(el, "outline is not allowlisted");
        if (e) return e;
      }
      if (runHost && changesPaint && backgroundUnknown(el)) {
        const e = take(el, "background is not allowlisted");
        if (e) return e;
      }
      const nodes = [el, ...el.querySelectorAll("*")];
      if (nodes.length > TEXT_DESCENDANT_CAP) {
        if (guard) continue;
        const e = take(el, "too many descendants");
        if (e) return e;
      }
      for (const node of nodes) {
        if (onlyNode && node !== onlyNode) continue;
        if (node !== el && !isTextBearing(node) && !isFormControl(node)) continue;
        const err = checkNodeContrast(node);
        if (err) {
          const e = take(node, err);
          if (e) return e;
        }
      }
      if (!runHost) continue;
      const bg = effectiveBackgroundRgb(el);
      if (outlineColor) {
        if (!bg) {
          const e = take(el, "background is not allowlisted");
          if (e) return e;
        } else if (contrastRatio(outlineColor, bg) < 3) {
          const e = take(el, "contrast is not allowlisted");
          if (e) return e;
        }
      }
      if (!isState && borderColor) {
        if (!bg) {
          const e = take(el, "background is not allowlisted");
          if (e) return e;
        } else if (contrastRatio(borderColor, bg) < 3) {
          const e = take(el, "contrast is not allowlisted");
          if (e) return e;
        }
      }
    }
  }
  return null;
}

function snapshotOutOfFlowRects(root, op) {
  const map = new Map();
  const scope = "querySelectorAll" in root ? root : docOf(root);
  for (const rule of op.rules || []) {
    let matches;
    try {
      matches = scope.querySelectorAll(serializeSelectorForQuery(rule.selector));
    } catch {
      continue;
    }
    for (const el of matches) {
      const anc = outOfFlowAncestor(el);
      if (anc && !map.has(anc)) map.set(anc, anc.getBoundingClientRect());
    }
  }
  return map;
}

function setSheetDisabled(style, disabled) {
  if (!style) return;
  style.disabled = Boolean(disabled);
  try {
    if (style.sheet) style.sheet.disabled = Boolean(disabled);
  } catch {
    /* ignore */
  }
}

function snapshotPaintContrast(root, op) {
  const ratios = new Map();
  const scope = "querySelectorAll" in root ? root : docOf(root);
  for (const rule of op.rules || []) {
    if (!rule.declarations?.some(d => d.property === "color" || d.property === "background-color")) continue;
    for (const el of scope.querySelectorAll(serializeSelectorForQuery(rule.selector))) {
      for (const node of [el, ...el.querySelectorAll("*")]) {
        if (!isTextBearing(node) && !isFormControl(node)) continue;
        const fg = parseComputedRgb(getComputedStyle(node).color);
        const bg = effectiveBackgroundRgb(node);
        if (fg) ratios.set(node, fg.alpha >= 0.99 && bg ? contrastRatio(fg.rgb, bg) : null);
      }
    }
  }
  return ratios;
}

function paintContrastRegression(before) {
  for (const [node, ratio] of before) {
    const fg = parseComputedRgb(getComputedStyle(node).color);
    const bg = effectiveBackgroundRgb(node);
    if (ratio === null || !fg || fg.alpha < 0.99 || !bg) return "background is not allowlisted";
    const after = contrastRatio(fg.rgb, bg);
    if (after + 0.001 < ratio) return "contrast ratio decreased";
    if (after < largeTextThreshold(node)) return "contrast is not allowlisted";
  }
  return null;
}

function applyInjectCss(root, op, index) {
  const doc = docOf(root);
  const id = cssKey(op);
  const existing = doc.getElementById(id);
  const beforeRects = snapshotOutOfFlowRects(root, op);
  const paintBefore = snapshotPaintContrast(root, op);
  let undo;
  let redo;
  if (existing && localTagName(existing) === "style") {
    const prev = existing.textContent ?? "";
    if (prev === op.css) {
      // A revoked transaction leaves a disabled sheet. Reapplying must actually
      // restore it before checking contrast; an identical disabled sheet is not a noop.
      const wasDisabled = existing.disabled || existing.sheet?.disabled;
      if (wasDisabled) setSheetDisabled(existing, false);
      if (!backstopsPaused) {
        const hostErr = paintContrastRegression(paintBefore) || cssMatchesViolateHostsOrContrast(root, op, "apply", beforeRects);
        if (hostErr) {
          if (wasDisabled) setSheetDisabled(existing, true);
          return { status: "miss", error: `ops[${index}] ${hostErr}` };
        }
      }
      if (wasDisabled) {
        return applied(() => setSheetDisabled(existing, true), () => setSheetDisabled(existing, false));
      }
      return noop();
    }
    existing.textContent = op.css;
    existing.disabled = false;
    existing.setAttribute("data-lift-css", "1");
    liftStyleNodes.add(existing);
    undo = () => {
      existing.textContent = prev;
      setSheetDisabled(existing, false);
    };
    redo = () => {
      existing.textContent = op.css;
      setSheetDisabled(existing, false);
    };
  } else {
    const style = doc.createElement("style");
    style.id = id;
    style.setAttribute("data-lift-css", "1");
    style.textContent = op.css;
    const parent = doc.head ?? doc.documentElement;
    parent.appendChild(style);
    liftStyleNodes.add(style);
    undo = () => {
      setSheetDisabled(style, true);
    };
    redo = () => {
      setSheetDisabled(style, false);
    };
  }
  const paintError = paintContrastRegression(paintBefore);
  if (paintError) {
    undo();
    if (!existing) doc.getElementById(id)?.remove();
    return { status: "miss", error: `ops[${index}] ${paintError}` };
  }
  if (!backstopsPaused) {
    const hostErr = cssMatchesViolateHostsOrContrast(root, op, "apply", beforeRects);
    if (hostErr) {
      undo();
      const live = doc.getElementById(id);
      if (live) live.remove();
      return { status: "miss", error: `ops[${index}] ${hostErr}` };
    }
  }
  return applied(undo, redo);
}

function alreadyLabelled(input) {
  if (input.getAttribute("data-labelled") === "1") return true;
  if (input.getAttribute("aria-label")) return true;
  if (input.getAttribute("aria-labelledby")) return true;
  const labels = input.labels;
  return Boolean(labels && labels.length > 0);
}

function applyWrapLabel(root, op, index) {
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const input = found.el;
  if (!(input instanceof Element)) return miss(index, op.selector);
  const tag = localTagName(input);
  if (tag !== "input" && tag !== "select" && tag !== "textarea") {
    if (elementForbiddenAsTextOrTagHost(input) || elementIsPageContainer(input)) {
      return { status: "miss", error: `ops[${index}] target is not allowlisted` };
    }
  }
  if (!isLabelableTextControl(input)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (alreadyLabelled(input)) return noop();
  const id = input.id;
  if (!id) return miss(index, op.selector, "input has no id");
  const doc = docOf(root);
  const label = doc.createElement("label");
  label.setAttribute("for", id);
  label.textContent = op.text;
  const prevSibling = input.previousElementSibling;
  const hint =
    prevSibling && prevSibling.classList.contains("visible-hint") ? prevSibling : null;
  const hadUnlabeled = input.hasAttribute("data-unlabeled");
  const unlabeledValue = hadUnlabeled ? input.getAttribute("data-unlabeled") : null;
  const hadLabelled = input.hasAttribute("data-labelled");
  const labelledValue = hadLabelled ? input.getAttribute("data-labelled") : null;
  input.removeAttribute("data-unlabeled");
  input.setAttribute("data-labelled", "1");
  if (hint) {
    if (hint.id) label.id = hint.id;
    replacementOf.set(hint, label);
    hint.replaceWith(label);
  } else input.insertAdjacentElement("beforebegin", label);
  const undo = () => {
    if (hint) {
      replacementOf.delete(hint);
      label.replaceWith(hint);
    } else label.remove();
    if (!hadLabelled) input.removeAttribute("data-labelled");
    else input.setAttribute("data-labelled", labelledValue ?? "");
    if (hadUnlabeled) input.setAttribute("data-unlabeled", unlabeledValue ?? "");
    else input.removeAttribute("data-unlabeled");
  };
  const redo = () => {
    input.removeAttribute("data-unlabeled");
    input.setAttribute("data-labelled", "1");
    if (hint) {
      replacementOf.set(hint, label);
      hint.replaceWith(label);
    } else input.insertAdjacentElement("beforebegin", label);
  };
  return applied(undo, redo);
}

function safeKeyboardHost(el) {
  return Boolean(accessibleName(el) && hostHasClickAffordance(el) &&
    !inHiddenOrInertSubtree(el) && !elementHasInteractiveDescendant(el) &&
    !isContentEditableHost(el));
}

function applyMakeFocusable(root, op, index) {
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const el = found.el;
  if (!(el instanceof HTMLElement)) return miss(index, op.selector);
  if (elementForbiddenAsTextOrTagHost(el) || elementIsPageContainer(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (!isNativeInteractiveHost(el) && !safeKeyboardHost(el))
    return { status: "miss", error: `ops[${index}] named activation handler required` };
  if (el.getAttribute("data-lift-focusable") === "1") return noop();
  const hadTab = el.hasAttribute("tabindex");
  const prevTab = el.getAttribute("tabindex");
  el.tabIndex = 0;
  el.setAttribute("data-lift-focusable", "1");
  return applied(
    () => {
      el.removeAttribute("data-lift-focusable");
      if (!hadTab) el.removeAttribute("tabindex");
      else el.setAttribute("tabindex", prevTab ?? "0");
    },
    () => {
      el.tabIndex = 0;
      el.setAttribute("data-lift-focusable", "1");
    },
  );
}

function applyBindEnterToClick(root, op, index) {
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const el = found.el;
  if (!(el instanceof HTMLElement)) return miss(index, op.selector);
  if (elementForbiddenAsTextOrTagHost(el) || elementIsPageContainer(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (elementHasInteractiveDescendant(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (!isNativeInteractiveHost(el) && !safeKeyboardHost(el))
    return { status: "miss", error: `ops[${index}] named activation handler required` };
  if (el.getAttribute("data-lift-enter") === "1") return noop();
  let stop = installActivationBridge(el, { space: false });
  el.setAttribute("data-lift-enter", "1");
  return applied(
    () => {
      stop();
      stop = () => {};
      el.removeAttribute("data-lift-enter");
    },
    () => {
      stop = installActivationBridge(el, { space: false });
      el.setAttribute("data-lift-enter", "1");
    },
  );
}

const FORWARDED_TO = new WeakMap();
const replacementRoot = new WeakMap();
const replacementOf = new WeakMap();

function alreadyForwardedTo(event, target) {
  const set = FORWARDED_TO.get(event);
  return Boolean(set && set.has(target));
}

function markForwardedTo(event, target) {
  let set = FORWARDED_TO.get(event);
  if (!set) {
    set = new Set();
    FORWARDED_TO.set(event, set);
  }
  set.add(target);
}

function isNativeActivator(el) {
  const tag = localTagName(el);
  if (tag === "button") return true;
  if (tag === "a" && el.hasAttribute("href")) return true;
  return false;
}

function forwardUiEvents(from, to) {
  const nativeActivator = isNativeActivator(from);
  const onClick = (event) => {
    if (alreadyForwardedTo(event, to)) return;
    markForwardedTo(event, to);
    let copy;
    try {
      copy = new event.constructor(event.type, event);
    } catch {
      copy = new Event(event.type, { bubbles: event.bubbles, cancelable: event.cancelable });
    }
    markForwardedTo(copy, to);
    const prior = FORWARDED_TO.get(event);
    if (prior) FORWARDED_TO.set(copy, new Set(prior));
    to.dispatchEvent(copy);
  };
  from.addEventListener("click", onClick);
  let onKey = null;
  if (!nativeActivator) {
    onKey = (event) => {
      if (from.getAttribute("data-lift-enter") === "1") return;
      if (alreadyForwardedTo(event, to)) return;
      markForwardedTo(event, to);
      let copy;
      try {
        copy = new event.constructor(event.type, event);
      } catch {
        copy = new Event(event.type, { bubbles: event.bubbles, cancelable: event.cancelable });
      }
      markForwardedTo(copy, to);
      const prior = FORWARDED_TO.get(event);
      if (prior) FORWARDED_TO.set(copy, new Set(prior));
      to.dispatchEvent(copy);
    };
    from.addEventListener("keydown", onKey);
  }
  return () => {
    from.removeEventListener("click", onClick);
    if (onKey) from.removeEventListener("keydown", onKey);
  };
}

function isActivationKey(event, space) {
  if (event.key === "Enter") return "enter";
  if (space && (event.key === " " || event.key === "Spacebar")) return "space";
  return null;
}

function installActivationBridge(el, opts) {
  const space = Boolean(opts && opts.space);
  let spaceArmed = false;
  let keyOnHost = false;
  const stopClickGate = installHostClickGate(el);
  const onClickCapture = (event) => {
    if (event.detail !== 0) return;
    if (lastKeyTarget !== el) return;
    markHostClicked(el);
  };
  el.addEventListener("click", onClickCapture, true);
  const deferOwnClick = () => {
    setTimeout(() => {
      const already = hostClickedThisKey(el);
      keyOnHost = false;
      if (already) {
        if (clickDuringKeyDispatch === el) clickDuringKeyDispatch = null;
        return;
      }
      synthesizingClick = true;
      try {
        el.click();
      } finally {
        synthesizingClick = false;
        if (clickDuringKeyDispatch === el) clickDuringKeyDispatch = null;
      }
    }, 0);
  };
  const onKeyDown = (event) => {
    if (event.target !== el) return;
    const kind = isActivationKey(event, space);
    if (!kind) return;
    if (event.repeat) return;
    keyOnHost = true;
    if (kind === "space") {
      spaceArmed = true;
      event.preventDefault();
      return;
    }
    if (event.defaultPrevented) return;
    event.preventDefault();
    deferOwnClick();
  };
  const onKeyUp = (event) => {
    if (event.target !== el) return;
    if (!space) return;
    if (event.key !== " " && event.key !== "Spacebar") return;
    if (!spaceArmed) return;
    spaceArmed = false;
    if (event.repeat) return;
    if (event.defaultPrevented) return;
    event.preventDefault();
    deferOwnClick();
  };
  el.addEventListener("keydown", onKeyDown);
  el.addEventListener("keyup", onKeyUp);
  return () => {
    stopClickGate();
    el.removeEventListener("click", onClickCapture, true);
    el.removeEventListener("keydown", onKeyDown);
    el.removeEventListener("keyup", onKeyUp);
  };
}

function hostHasClickAffordance(el) {
  if (el.getAttribute?.("onclick")?.trim() && typeof el.onclick === "function") return true;
  if (typeof el.onclick === "function") return true;
  if (typeof window !== "undefined" && window.__liftActivation?.has(el, "click")) return true;
  return false;
}

function inHiddenOrInertSubtree(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    if (isAriaHiddenChain(node)) return true;
    if (node.inert === true || (node.hasAttribute && node.hasAttribute("inert"))) return true;
    node = node.parentElement;
  }
  return false;
}

function applyPromoteToControl(root, op, index) {
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const el = found.el;
  if (!(el instanceof HTMLElement)) return miss(index, op.selector);
  if (elementForbiddenAsTextOrTagHost(el) || elementIsPageContainer(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (!promoteHostAllowed(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (el.parentElement && elementOrAncestorInteractive(el.parentElement)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (elementHasInteractiveDescendant(el) || elementHasVoidOrControlDescendant(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (hasBlockPromoteChild(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (inHiddenOrInertSubtree(el) || isContentEditableHost(el)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (!hostHasClickAffordance(el)) {
    return { status: "miss", error: `ops[${index}] click affordance required` };
  }
  if (!accessibleName(el)) {
    return { status: "miss", error: `ops[${index}] accessible name required` };
  }
  const role = op.as === "link" ? "link" : "button";
  if (el.getAttribute("data-lift-promoted") === role) return noop();
  const hadRole = el.hasAttribute("role");
  const prevRole = el.getAttribute("role");
  const hadTab = el.hasAttribute("tabindex");
  const prevTab = el.getAttribute("tabindex");
  const hadMark = el.hasAttribute("data-lift-promoted");
  const prevMark = el.getAttribute("data-lift-promoted");
  el.setAttribute("role", role);
  el.tabIndex = 0;
  el.setAttribute("data-lift-promoted", role);
  let stop = installActivationBridge(el, { space: role === "button" });
  const restore = () => {
    stop();
    stop = () => {};
    if (!hadMark) el.removeAttribute("data-lift-promoted");
    else el.setAttribute("data-lift-promoted", prevMark ?? "");
    if (!hadTab) el.removeAttribute("tabindex");
    else el.setAttribute("tabindex", prevTab ?? "0");
    if (!hadRole) el.removeAttribute("role");
    else el.setAttribute("role", prevRole ?? "");
  };
  const reapply = () => {
    el.setAttribute("role", role);
    el.tabIndex = 0;
    el.setAttribute("data-lift-promoted", role);
    stop = installActivationBridge(el, { space: role === "button" });
  };
  const contrastErr = checkNodeContrast(el);
  if (contrastErr) {
    restore();
    return { status: "miss", error: `ops[${index}] ${contrastErr}` };
  }
  return applied(restore, reapply);
}

function findMount(root, mountId) {
  const scope = "querySelectorAll" in root ? root : docOf(root);
  for (const el of scope.querySelectorAll("[data-lift-mount]")) {
    if (el.getAttribute("data-lift-mount") === mountId) return el;
  }
  return null;
}

function applyInsertHtml(root, op, index) {
  const key = mountKeyFor(op);
  if (findMount(root, key)) return noop();
  const found = queryOne(root, op.selector);
  if (found.error) return miss(index, op.selector, found.error);
  const target = found.el;
  if (!(target instanceof Element)) return miss(index, op.selector);
  if (elementForbiddenAsTextOrTagHost(target) || elementIsPageContainer(target)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (elementOrAncestorInteractive(target)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  const doc = docOf(root);
  if (!isSafeInsertHtml(op.html, doc)) {
    return { status: "miss", error: `ops[${index}] html is not allowlisted` };
  }
  const fragment = sanitizeInsertHtml(op.html, doc);
  if (!fragment) return { status: "miss", error: `ops[${index}] html is not allowlisted` };
  for (const node of fragment.querySelectorAll("*")) {
    for (const attr of [...node.attributes]) {
      if (attributeWouldHideInteractive(attr.name, attr.value, node)) {
        return { status: "miss", error: `ops[${index}] html is not allowlisted` };
      }
    }
  }
  const holder = doc.createElement("span");
  holder.setAttribute("data-lift-mount", key);
  holder.setAttribute("data-lift-inserted", "1");
  holder.appendChild(fragment);
  switch (op.position) {
    case "before":
      target.before(holder);
      break;
    case "after":
      target.after(holder);
      break;
    case "prepend":
      target.prepend(holder);
      break;
    case "append":
      target.append(holder);
      break;
    default:
      return { status: "miss", error: `ops[${index}] position must be before|after|prepend|append` };
  }
  return applied(
    () => {
      holder.remove();
    },
    () => {
      switch (op.position) {
        case "before":
          target.before(holder);
          break;
        case "after":
          target.after(holder);
          break;
        case "prepend":
          target.prepend(holder);
          break;
        case "append":
          target.append(holder);
          break;
        default:
          break;
      }
    },
  );
}

function applyToggleDisclosure(root, op, index) {
  const triggerFound = queryOne(root, op.trigger);
  if (triggerFound.error) return miss(index, op.trigger, triggerFound.error);
  const panelFound = queryOne(root, op.panel);
  if (panelFound.error) return miss(index, op.panel, panelFound.error);
  const trigger = triggerFound.el;
  const panel = panelFound.el;
  if (!(trigger instanceof HTMLElement) || !(panel instanceof HTMLElement)) {
    return miss(index, op.trigger);
  }
  if (elementForbiddenAsTextOrTagHost(trigger) || elementForbiddenAsTextOrTagHost(panel)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (elementIsPageContainer(trigger) || elementIsPageContainer(panel)) {
    return { status: "miss", error: `ops[${index}] target is not allowlisted` };
  }
  if (trigger.getAttribute("data-lift-disclosure") === "1") return noop();
  const hadExpanded = trigger.hasAttribute("aria-expanded");
  const prevExpanded = trigger.getAttribute("aria-expanded");
  const hadOpen = panel.classList.contains("lift-open");
  const onClick = (event) => {
    if (!trigger.contains(event.target)) return;
    const open = panel.classList.toggle("lift-open");
    trigger.setAttribute("aria-expanded", open ? "true" : "false");
  };
  trigger.addEventListener("click", onClick);
  trigger.setAttribute("data-lift-disclosure", "1");
  if (!hadExpanded) trigger.setAttribute("aria-expanded", "false");
  return applied(
    () => {
      trigger.removeEventListener("click", onClick);
      trigger.removeAttribute("data-lift-disclosure");
      if (!hadExpanded) trigger.removeAttribute("aria-expanded");
      else trigger.setAttribute("aria-expanded", prevExpanded ?? "false");
      if (!hadOpen) panel.classList.remove("lift-open");
      else panel.classList.add("lift-open");
    },
    () => {
      trigger.addEventListener("click", onClick);
      trigger.setAttribute("data-lift-disclosure", "1");
      if (!hadExpanded) trigger.setAttribute("aria-expanded", "false");
    },
  );
}

function applyOp(root, op, index) {
  switch (op.op) {
    case "setAttribute":
      return applySetAttribute(root, op, index);
    case "setText":
      return applySetText(root, op, index);
    case "injectCSS":
      return applyInjectCss(root, op, index);
    case "wrapLabel":
      return applyWrapLabel(root, op, index);
    case "makeFocusable":
      return applyMakeFocusable(root, op, index);
    case "bindEnterToClick":
      return applyBindEnterToClick(root, op, index);
    case "promoteToControl":
      return applyPromoteToControl(root, op, index);
    case "insertHTML":
      return applyInsertHtml(root, op, index);
    case "toggleDisclosure":
      return applyToggleDisclosure(root, op, index);
    default:
      return { status: "miss", error: `ops[${index}] unknown op: ${String(op.op)}` };
  }
}

function runUndo(item) {
  if (!item) return;
  if (typeof item === "function") item();
  else if (typeof item.undo === "function") item.undo();
}

function snapshotScroll(doc, node) {
  const view = doc && doc.defaultView;
  const winX = view && typeof view.scrollX === "number" ? view.scrollX : 0;
  const winY = view && typeof view.scrollY === "number" ? view.scrollY : 0;
  const positions = [];
  const push = (el) => {
    if (!el || typeof el.scrollTop !== "number") return;
    positions.push([el, el.scrollTop, el.scrollLeft]);
  };
  if (doc) {
    push(doc.scrollingElement || doc.documentElement);
    push(doc.documentElement);
    push(doc.body);
  }
  let cur = node && node.nodeType === 1 ? node : null;
  while (cur) {
    push(cur);
    cur = cur.parentElement;
  }
  return { view, winX, winY, positions };
}

function scrollSnapshotChanged(a, b) {
  if (!a || !b) return false;
  if (a.winX !== b.winX || a.winY !== b.winY) return true;
  const n = Math.min(a.positions.length, b.positions.length);
  for (let i = 0; i < n; i += 1) {
    if (a.positions[i][1] !== b.positions[i][1] || a.positions[i][2] !== b.positions[i][2]) {
      return true;
    }
  }
  return false;
}

function restoreScrollSnapshot(snap) {
  if (!snap) return;
  const view = snap.view;
  if (view && typeof view.scrollTo === "function") {
    const curX = typeof view.scrollX === "number" ? view.scrollX : 0;
    const curY = typeof view.scrollY === "number" ? view.scrollY : 0;
    if (curX !== snap.winX || curY !== snap.winY) view.scrollTo(snap.winX, snap.winY);
  }
  for (const [el, top, left] of snap.positions) {
    if (el.scrollTop !== top) el.scrollTop = top;
    if (el.scrollLeft !== left) el.scrollLeft = left;
  }
}

function undoAll(undos) {
  runtimeStats.undos += 1;
  for (let i = undos.length - 1; i >= 0; i -= 1) {
    try {
      runUndo(undos[i]);
    } catch {
      /* fail-open: best-effort undo */
    }
  }
}

function hardUndoAll(root, spec, undos) {
  undoAll(undos);
}

function specStyleElements(root, spec) {
  const doc = docOf(root);
  const out = [];
  for (const op of spec.ops || []) {
    if (op.op !== "injectCSS") continue;
    const el = doc.getElementById(cssKey(op));
    if (el) out.push(el);
  }
  return out;
}

function liveSuccessor(el) {
  let cur = el;
  const seen = new Set();
  while (cur && !cur.isConnected) {
    if (seen.has(cur)) return null;
    seen.add(cur);
    cur = replacementOf.get(cur);
  }
  return cur && cur.isConnected ? cur : null;
}

function isFocusableSnap(el) {
  if (!(el instanceof HTMLElement)) return false;
  if ("disabled" in el && el.disabled) return false;
  if ((el.getAttribute("aria-disabled") || "").trim().toLowerCase() === "true") return false;
  return el.tabIndex >= 0;
}

function documentHasLayout(doc) {
  const body = doc && doc.body;
  if (!body || typeof body.getBoundingClientRect !== "function") return false;
  for (const child of body.children) {
    if (typeof child.getBoundingClientRect !== "function") continue;
    const box = child.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) return true;
  }
  return false;
}

function isRenderedVisible(el) {
  if (!(el instanceof Element)) return false;
  if ("hidden" in el && el.hidden) return false;
  if (el.hasAttribute && el.hasAttribute("hidden")) return false;
  const style = getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none") return false;
  const opacityRaw = String(style.opacity || "").trim();
  if (opacityRaw !== "") {
    const opacity = Number(opacityRaw);
    if (Number.isFinite(opacity) && opacity <= 0) return false;
  }
  if (!documentHasLayout(el.ownerDocument)) return true;
  const rects = typeof el.getClientRects === "function" ? el.getClientRects() : [];
  if (!rects || rects.length === 0) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function computedRole(el) {
  const explicit = String(el.getAttribute("role") || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)[0];
  if (explicit) return explicit;
  const tag = localTagName(el);
  if (tag === "button") return "button";
  if (tag === "a" && el.hasAttribute("href")) return "link";
  if (tag === "summary") return "button";
  if (tag === "textarea") return "textbox";
  if (tag === "select") return "combobox";
  if (tag === "input") {
    const type = (el.getAttribute("type") || "text").trim().toLowerCase();
    if (type === "checkbox") return "checkbox";
    if (type === "radio") return "radio";
    if (type === "submit" || type === "reset" || type === "button" || type === "image") return "button";
    return "textbox";
  }
  return tag;
}

function accessibleName(el) {
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const doc = el.ownerDocument;
    const parts = by
      .trim()
      .split(/\s+/)
      .map((id) => (doc.getElementById(id)?.textContent || "").trim())
      .filter(Boolean);
    if (parts.length) return parts.join(" ");
  }
  const aria = (el.getAttribute("aria-label") || "").trim();
  if (aria) return aria;
  const labels = el.labels;
  if (labels && labels.length) {
    const t = [...labels]
      .map((lab) => (lab.textContent || "").trim())
      .filter(Boolean)
      .join(" ");
    if (t) return t;
  }
  const wrap = typeof el.closest === "function" ? el.closest("label") : null;
  if (wrap && wrap !== el) {
    const t = (wrap.textContent || "").trim();
    if (t) return t;
  }
  if (el.id) {
    try {
      const lab = el.ownerDocument.querySelector(`label[for="${CSS.escape ? CSS.escape(el.id) : el.id}"]`);
      const t = (lab?.textContent || "").trim();
      if (t) return t;
    } catch {
      /* ignore */
    }
  }
  const text = (el.textContent || "").trim();
  if (text) return text;
  const alt = (el.getAttribute("alt") || "").trim();
  if (alt) return alt;
  return (el.getAttribute("title") || "").trim();
}

function normalizeName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function visibleText(el) {
  if (!el) return "";
  // Form values/options are not visible labels (WCAG label-in-name). Preserve actual
  // associated labels and input-button value text, without requiring every option in a select's name.
  const tag = localTagName(el);
  if (["input", "select", "textarea"].includes(tag)) {
    const type = String(el.getAttribute("type") || "").toLowerCase();
    if (tag === "input" && ["button", "submit", "reset"].includes(type)) return normalizeName(el.value || "");
    return normalizeName(Array.from(el.labels || []).map((label) => label.textContent || "").join(" "));
  }
  const clone = el.cloneNode(true);
  if (clone.querySelectorAll) {
    for (const hidden of clone.querySelectorAll("[aria-hidden='true']")) hidden.remove();
  }
  return normalizeName(clone.textContent);
}

function nameContainsVisible(name, visible) {
  const vis = normalizeName(visible);
  if (!vis) return true;
  return normalizeName(name).includes(vis);
}

function labelInNameHolds(el, name) {
  return nameContainsVisible(name, visibleText(el));
}

function proposedAccessibleName(root, el, attrName, value) {
  if (attrName === "aria-label") return value;
  if (attrName === "aria-labelledby") {
    const ids = String(value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return ids
      .map((id) => (resolveForTarget(root, id)?.textContent || "").trim())
      .filter(Boolean)
      .join(" ");
  }
  return accessibleName(el);
}

function formOwnerOf(el) {
  if (!el) return null;
  if ("form" in el && el.form) return el.form;
  return typeof el.closest === "function" ? el.closest("form") : null;
}

function hitTargetAtCenter(el) {
  const doc = el.ownerDocument;
  const view = doc && doc.defaultView;
  if (!view || typeof view.document.elementFromPoint !== "function") return null;
  const box = el.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const vw = view.innerWidth || 0;
  const vh = view.innerHeight || 0;
  if (x < 0 || y < 0 || x > vw || y > vh) return null;
  try {
    return view.document.elementFromPoint(x, y);
  } catch {
    return null;
  }
}

function hitIsSelfOrDescendant(el, hit) {
  if (!hit || !el) return false;
  return hit === el || (typeof el.contains === "function" && el.contains(hit));
}

function inViewport(el) {
  const box = el.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return false;
  const view = el.ownerDocument && el.ownerDocument.defaultView;
  const vw = view ? view.innerWidth : 0;
  const vh = view ? view.innerHeight : 0;
  if (!vw && !vh) return box.top >= 0 && box.left >= 0;
  return box.bottom > 0 && box.right > 0 && box.top < vh && box.left < vw;
}

function isOverflowClipped(el) {
  const box = el.getBoundingClientRect();
  let node = el.parentElement;
  while (node && node.nodeType === 1) {
    const style = getComputedStyle(node);
    const overflow = String(style.overflow || "").toLowerCase();
    if (overflow === "hidden" || overflow === "clip" || overflow === "auto" || overflow === "scroll") {
      const parent = node.getBoundingClientRect();
      if (
        box.top < parent.top - 1 ||
        box.left < parent.left - 1 ||
        box.bottom > parent.bottom + 1 ||
        box.right > parent.right + 1
      ) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function isAriaHiddenChain(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    if ((node.getAttribute("aria-hidden") || "").trim().toLowerCase() === "true") return true;
    node = node.parentElement;
  }
  return false;
}

function snapshotA11y(el) {
  const tag = localTagName(el);
  const focusable = isFocusableSnap(el);
  const hit = focusable && inViewport(el) ? hitTargetAtCenter(el) : null;
  return {
    el,
    focusable,
    visible: isRenderedVisible(el),
    role: computedRole(el),
    name: accessibleName(el),
    visibleText: visibleText(el),
    ariaHidden: isAriaHiddenChain(el),
    ariaDisabled: (el.getAttribute("aria-disabled") || "").trim().toLowerCase() === "true",
    buttonType: tag === "button" ? (el.getAttribute("type") || "submit").toLowerCase() : null,
    formOwner: formOwnerOf(el),
    hitOk: Boolean(hit && hitIsSelfOrDescendant(el, hit)),
    clipped: isOverflowClipped(el),
  };
}

let rectCache = null;

function cachedRect(el) {
  if (!el) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  if (!rectCache) return el.getBoundingClientRect();
  let box = rectCache.get(el);
  if (!box) {
    box = el.getBoundingClientRect();
    rectCache.set(el, box);
  }
  return box;
}

function withRectCache(fn) {
  const prev = rectCache;
  rectCache = new WeakMap();
  try {
    return fn();
  } finally {
    rectCache = prev;
  }
}

function isPositionedOverlay(el) {
  const pos = String(getComputedStyle(el).position || "").toLowerCase();
  return pos === "fixed" || pos === "sticky" || pos === "absolute";
}

function collectOverlayElements(root, spec) {
  const scope = "querySelectorAll" in root ? root : docOf(root);
  const overlays = [];
  const seen = new Set();
  const add = (el) => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    overlays.push(el);
  };
  for (const op of spec.ops || []) {
    if (op.op !== "injectCSS") continue;
    for (const rule of op.rules || []) {
      let matches;
      try {
        matches = scope.querySelectorAll(serializeSelectorForQuery(rule.selector));
      } catch {
        continue;
      }
      const grows = (rule.declarations || []).some((d) => SIZE_GROWING_PROPS.has(d.property));
      for (const host of matches) {
        if (grows || isPositionedOverlay(host)) add(host);
        if (typeof host.querySelectorAll !== "function") continue;
        for (const child of host.querySelectorAll("*")) {
          if (isPositionedOverlay(child)) add(child);
        }
      }
    }
  }
  return overlays;
}

function rectIntersection(a, b) {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0) return null;
  return { left, top, right, bottom, width, height };
}

function pointInViewport(doc, x, y) {
  const view = doc && doc.defaultView;
  const vw = view ? view.innerWidth || 0 : 0;
  const vh = view ? view.innerHeight || 0 : 0;
  if (!vw && !vh) return true;
  return x >= 0 && y >= 0 && x <= vw && y <= vh;
}

function elementsFromPointAt(doc, x, y) {
  if (!doc || typeof doc.elementsFromPoint !== "function") return [];
  if (!pointInViewport(doc, x, y)) return [];
  try {
    return [...doc.elementsFromPoint(x, y)];
  } catch {
    return [];
  }
}

function stacksAbove(overlay, control) {
  const os = getComputedStyle(overlay);
  const cs = getComputedStyle(control);
  const oz = Number.parseFloat(os.zIndex);
  const cz = Number.parseFloat(cs.zIndex);
  if (Number.isFinite(oz) && Number.isFinite(cz) && oz !== cz) return oz > cz;
  const oPos = String(os.position || "") !== "static";
  const cPos = String(cs.position || "") !== "static";
  if (oPos !== cPos) return oPos;
  if (typeof overlay.compareDocumentPosition === "function") {
    return Boolean(overlay.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING);
  }
  return false;
}

function overlayPaintsAbove(overlay, control, inter) {
  const doc = control.ownerDocument;
  const x = inter.left + inter.width / 2;
  const y = inter.top + inter.height / 2;
  if (!pointInViewport(doc, x, y)) return stacksAbove(overlay, control);
  const hits = elementsFromPointAt(doc, x, y);
  if (hits.length === 0) return stacksAbove(overlay, control);
  for (const hit of hits) {
    if (hit === overlay || (overlay.contains && overlay.contains(hit))) return true;
    if (hit === control || (control.contains && control.contains(hit))) return false;
  }
  return false;
}

function unionRects(els) {
  let u = null;
  for (const el of els) {
    const r = cachedRect(el);
    if (r.width <= 0 && r.height <= 0) continue;
    if (!u) {
      u = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      continue;
    }
    u.left = Math.min(u.left, r.left);
    u.top = Math.min(u.top, r.top);
    u.right = Math.max(u.right, r.right);
    u.bottom = Math.max(u.bottom, r.bottom);
  }
  return u;
}

function rectsCouldOverlap(a, b) {
  if (!a || !b) return true;
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

function coverageHitsFor(control, overlays) {
  const crect = cachedRect(control);
  const area = crect.width * crect.height;
  if (area <= 0) return [];
  const hits = [];
  const cx = crect.left + crect.width / 2;
  const cy = crect.top + crect.height / 2;
  for (const overlay of overlays) {
    if (overlay === control) continue;
    if (control.contains && control.contains(overlay)) continue;
    if (overlay.contains && overlay.contains(control)) continue;
    const orect = cachedRect(overlay);
    const inter = rectIntersection(crect, orect);
    if (!inter) continue;
    const areaHit = inter.width * inter.height / area >= 0.25;
    const centerHit = cx >= orect.left && cx <= orect.right && cy >= orect.top && cy <= orect.bottom;
    if (!areaHit && !centerHit) continue;
    if (!overlayPaintsAbove(overlay, control, inter)) continue;
    hits.push(overlay);
  }
  return hits;
}

function specGrowsBox(spec) {
  for (const op of spec.ops || []) {
    if (op.op !== "injectCSS") continue;
    for (const rule of op.rules || []) {
      for (const d of rule.declarations || []) {
        if (SIZE_GROWING_PROPS.has(d.property)) return true;
      }
    }
  }
  return false;
}

function overlayIsRendered(el) {
  if (!el || !el.isConnected) return false;
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const box = cachedRect(el);
  return box.width > 0 && box.height > 0;
}

function overlayCoverageViolation(root, spec, snapshots, extraFocusables, mode, opts) {
  if (!specGrowsBox(spec)) return null;
  const overlays = collectOverlayElements(root, spec);
  if (overlays.length === 0) return null;
  const renderedAtApply = snapshots.renderedOverlays;
  const items = [];
  const seen = new Set();
  for (const snap of snapshots) {
    const live = liveSuccessor(snap.el) || (snap.el.isConnected ? snap.el : null);
    if (!live || !snap.focusable) continue;
    seen.add(live);
    items.push({ el: live, before: snap.overlayHits || [] });
  }
  for (const el of extraFocusables || []) {
    if (!el || seen.has(el) || !isFocusableSnap(el)) continue;
    seen.add(el);
    items.push({ el, before: [] });
  }
  if (mode !== "guard") {
    for (const el of collectFocusables(root)) {
      if (!el || seen.has(el) || !isFocusableSnap(el)) continue;
      seen.add(el);
      items.push({ el, before: [] });
    }
  }
  const grownUnion = unionRects(overlays);
  const skipBy = opts && opts.skipBy;
  const onlyNode = opts && opts.onlyNode;
  for (const item of items) {
    if (skipBy && skipBy.get(item.el)?.has("covered control")) continue;
    if (onlyNode && item.el !== onlyNode) continue;
    if (grownUnion && !rectsCouldOverlap(cachedRect(item.el), grownUnion)) continue;
    const after = coverageHitsFor(item.el, overlays);
    const beforeSet = new Set(item.before);
    for (const overlay of after) {
      if (beforeSet.has(overlay)) continue;
      if (mode === "guard" && renderedAtApply && !renderedAtApply.has(overlay)) continue;
      lastFailNode = item.el;
      return "covered control";
    }
  }
  return null;
}

function addedFocusablesFromRecords(records) {
  const out = [];
  if (!records) return out;
  for (const rec of records) {
    for (const node of rec.addedNodes || []) {
      if (!node || node.nodeType !== 1) continue;
      if (isFocusableSnap(node)) out.push(node);
      if (typeof node.querySelectorAll !== "function") continue;
      for (const child of node.querySelectorAll(
        'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])',
      )) {
        if (isFocusableSnap(child)) out.push(child);
      }
    }
  }
  return out;
}

function opMatchSelectors(op) {
  if (op.op === "injectCSS") {
    return (op.rules || []).map((rule) => serializeSelectorForQuery(rule.selector));
  }
  if (op.op === "toggleDisclosure") return [op.trigger, op.panel];
  return op.selector ? [op.selector] : [];
}

function shouldWatch(el) {
  if (!el || el.nodeType !== 1) return false;
  return isInteractiveElement(el) || isFocusableSnap(el);
}

function addWatched(set, el) {
  if (shouldWatch(el)) set.add(el);
}

function collectFocusables(root) {
  const doc = docOf(root);
  const scope = "querySelectorAll" in root ? root : doc;
  const out = [];
  let nodes;
  try {
    nodes = scope.querySelectorAll(
      'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])',
    );
  } catch {
    return out;
  }
  for (const el of nodes) out.push(el);
  return out;
}

function collectWatchElements(root, spec) {
  const scope = "querySelectorAll" in root ? root : docOf(root);
  const watched = new Set();
  const matches = [];
  for (const op of spec.ops) {
    for (const selector of opMatchSelectors(op)) {
      let found;
      try {
        found = scope.querySelectorAll(selector);
      } catch {
        continue;
      }
      if (found.length > WATCH_NODE_CAP) {
        return { error: "too many watched nodes" };
      }
      for (const el of found) {
        matches.push(el);
        watched.add(el);
        if (watched.size > WATCH_NODE_CAP) return { error: "too many watched nodes" };
        if (typeof el.querySelectorAll === "function") {
          for (const child of el.querySelectorAll("*")) {
            addWatched(watched, child);
            if (watched.size > WATCH_NODE_CAP) {
              return { error: "too many watched nodes" };
            }
          }
        }
        let anc = el.parentElement;
        while (anc) {
          if (shouldWatch(anc)) watched.add(anc);
          if (watched.size > WATCH_NODE_CAP) {
            return { error: "too many watched nodes" };
          }
          anc = anc.parentElement;
        }
      }
    }
  }
  if (watched.size > WATCH_NODE_CAP) return { error: "too many watched nodes" };
  return { elements: [...watched], matches };
}

function roleMustBeStable(role) {
  if (!role) return false;
  if (INTERACTIVE_ROLES.has(role) || LANDMARK_ROLES.has(role) || STRUCTURAL_ROLES.has(role)) {
    return true;
  }
  if (/^h[1-6]$/.test(role)) return true;
  if (role === "li" || role === "ul" || role === "ol" || role === "dl" || role === "dt" || role === "dd") {
    return true;
  }
  if (role === "label" || role === "table" || role === "tr" || role === "td" || role === "th") return true;
  return false;
}

function failGuard(err, node) {
  lastFailNode = node || null;
  return err;
}

function monotonicityViolation(root, snapshots, opts) {
  const skipBy = opts && opts.skipBy;
  const onlyNode = opts && opts.onlyNode;
  const take = (node, err) => {
    if (skipBy && node && skipBy.get(node)?.has(err)) return null;
    return failGuard(err, node);
  };
  for (const before of snapshots) {
    const live = liveSuccessor(before.el) || (before.el.isConnected ? before.el : null);
    if (onlyNode && live !== onlyNode) continue;
    if (!live) {
      if (before.focusable || (before.role && INTERACTIVE_ROLES.has(before.role))) {
        const e = take(before.el, "lost interactive element");
        if (e) return e;
      }
      continue;
    }
    const after = snapshotA11y(live);
    if (before.focusable && !after.focusable) {
      const e = take(live, "lost focusability");
      if (e) return e;
    }
    if (before.visible && !after.visible) {
      const e = take(live, "lost visibility");
      if (e) return e;
    }
    if (before.role && after.role !== before.role && roleMustBeStable(before.role)) {
      const e = take(live, "changed role");
      if (e) return e;
    }
    const redundantImage = !before.focusable && live.getAttribute("alt") === "" &&
      redundantControlImage(live, before.name);
    if (before.name && !after.name && !redundantImage) {
      const e = take(live, "lost name");
      if (e) return e;
    }
    if (
      (before.focusable || after.focusable || isInteractiveElement(live)) &&
      after.visibleText &&
      !nameContainsVisible(after.name, after.visibleText)
    ) {
      const e = take(live, "lost visible name");
      if (e) return e;
    }
    if (!before.ariaHidden && after.ariaHidden) {
      const e = take(live, "became aria-hidden");
      if (e) return e;
    }
    if (!before.ariaDisabled && after.ariaDisabled) {
      const e = take(live, "became aria-disabled");
      if (e) return e;
    }
    if (before.buttonType && after.buttonType !== before.buttonType) {
      const e = take(live, "button type changed");
      if (e) return e;
    }
    if (before.formOwner && after.formOwner !== before.formOwner) {
      const e = take(live, "lost form owner");
      if (e) return e;
    }
    if (before.hitOk && inViewport(live)) {
      const hit = hitTargetAtCenter(live);
      if (!hitIsSelfOrDescendant(live, hit)) {
        const e = take(live, "lost hit target");
        if (e) return e;
      }
    }
    if (!before.clipped && after.clipped) {
      const e = take(live, "clipped by overflow");
      if (e) return e;
    }
  }
  return null;
}

function attachOverlayHits(root, spec, snapshots) {
  const overlays = collectOverlayElements(root, spec);
  const rendered = new Set();
  for (const overlay of overlays) {
    if (overlayIsRendered(overlay)) rendered.add(overlay);
  }
  snapshots.renderedOverlays = rendered;
  if (overlays.length === 0) return snapshots;
  for (const snap of snapshots) {
    if (!snap.focusable) continue;
    snap.overlayHits = coverageHitsFor(snap.el, overlays);
  }
  return snapshots;
}

function specContrastError(root, spec, mode, records, opts) {
  for (const op of spec.ops) {
    if (op.op !== "injectCSS") continue;
    const err = cssMatchesViolateHostsOrContrast(root, op, mode, null, records, opts);
    if (err) return err;
  }
  return null;
}

const activeGuards = [];
const guardsBySpecId = new Map();
const guardKickers = [];
let cssomWatchCount = 0;
let cssomCleanup = null;

function removeGuard(stop) {
  const i = activeGuards.indexOf(stop);
  if (i >= 0) activeGuards.splice(i, 1);
  for (const [id, entry] of guardsBySpecId) {
    if (entry === stop || (entry && entry.stop === stop)) guardsBySpecId.delete(id);
  }
}

function stopGuardForSpec(id) {
  const entry = guardsBySpecId.get(id);
  if (!entry) return [];
  const undos = entry.undos || [];
  try {
    entry.stop();
  } catch {
    /* already stopped */
  }
  return undos;
}

function kickAllGuards(reason) {
  for (const kick of [...guardKickers]) kick(reason);
}

function sampledPaintHash(root, spec) {
  const scope = "querySelectorAll" in root ? root : docOf(root);
  const els = [];
  for (const op of spec.ops || []) {
    if (op.op !== "injectCSS") continue;
    for (const rule of op.rules || []) {
      let matches;
      try {
        matches = scope.querySelectorAll(serializeSelectorForQuery(rule.selector));
      } catch {
        continue;
      }
      for (const el of matches) els.push(el);
    }
  }
  if (els.length === 0) return "";
  const take = Math.min(24, els.length);
  const parts = [];
  if (els.length <= 24) {
    for (const el of els) {
      const style = getComputedStyle(el);
      parts.push(`${style.color}|${style.backgroundColor}`);
    }
  } else {
    const start = sampleRoundRobin % els.length;
    sampleRoundRobin += 1;
    for (let i = 0; i < take; i += 1) {
      const el = els[(start + i) % els.length];
      const style = getComputedStyle(el);
      parts.push(`${style.color}|${style.backgroundColor}`);
    }
  }
  return parts.join(";");
}

function pageFingerprint(doc, root, spec) {
  const view = doc && doc.defaultView;
  let sheetCount = 0;
  let sheetLen = 0;
  let adoptedCount = 0;
  let adoptedLen = 0;
  try {
    sheetCount = doc.styleSheets ? doc.styleSheets.length : 0;
    for (const sheet of doc.styleSheets || []) {
      try {
        sheetLen += sheet.cssRules ? sheet.cssRules.length : 0;
      } catch {
        sheetLen += 1;
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const adopted = doc.adoptedStyleSheets || [];
    adoptedCount = adopted.length;
    for (const sheet of adopted) {
      try {
        adoptedLen += sheet.cssRules ? sheet.cssRules.length : 0;
      } catch {
        adoptedLen += 1;
      }
    }
  } catch {
    /* ignore */
  }
  const vw = view ? view.innerWidth : 0;
  const vh = view ? view.innerHeight : 0;
  const paint = root && spec ? sampledPaintHash(root, spec) : "";
  return `${mutationSeq}|${sheetCount}|${sheetLen}|${adoptedCount}|${adoptedLen}|${vw}x${vh}|${cssomGen}|${paint}`;
}

function overlayGeometryKey(root, spec) {
  if (!specGrowsBox(spec)) return "none";
  const overlays = collectOverlayElements(root, spec);
  const parts = [];
  for (const el of overlays) {
    const r = el.getBoundingClientRect();
    parts.push(
      `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`,
    );
  }
  const view = docOf(root).defaultView;
  return `${view ? view.innerWidth : 0}x${view ? view.innerHeight : 0}:${parts.join(";")}`;
}

function ensureCssomWatch() {
  cssomWatchCount += 1;
  if (cssomWatchCount > 1 || cssomCleanup) return;
  const view = typeof window !== "undefined" ? window : null;
  const doc = typeof document !== "undefined" ? document : null;
  if (!view || !doc) return;
  const onResize = () => kickAllGuards("resize");
  const onVis = () => kickAllGuards("visibility");
  const onLoad = (event) => {
    if (isLiftStyleTarget(event && event.target)) return;
    cssomGen += 1;
    kickAllGuards("cssom");
  };
  view.addEventListener("resize", onResize);
  doc.addEventListener("visibilitychange", onVis);
  doc.addEventListener("load", onLoad, true);
  doc.addEventListener("error", onLoad, true);
  const interval = view.setInterval(() => kickAllGuards("interval"), 1500);
  let unpatchSheet = () => {};
  try {
    const proto = CSSStyleSheet.prototype;
    const orig = proto.insertRule;
    if (typeof orig === "function" && !proto.insertRule.__liftPatched) {
      const wrapped = function insertRuleLifted(...args) {
        const result = orig.apply(this, args);
        cssomGen += 1;
        kickAllGuards("cssom");
        return result;
      };
      wrapped.__liftPatched = true;
      proto.insertRule = wrapped;
      unpatchSheet = () => {
        if (proto.insertRule === wrapped) proto.insertRule = orig;
      };
    }
  } catch {
    unpatchSheet = () => {};
  }
  cssomCleanup = () => {
    view.removeEventListener("resize", onResize);
    doc.removeEventListener("visibilitychange", onVis);
    doc.removeEventListener("load", onLoad, true);
    doc.removeEventListener("error", onLoad, true);
    view.clearInterval(interval);
    unpatchSheet();
    cssomCleanup = null;
  };
}

function uninstallPrototypePatches() {
  if (cssomCleanup) cssomCleanup();
}

function releaseCssomWatch() {
  cssomWatchCount = Math.max(0, cssomWatchCount - 1);
  if (cssomWatchCount === 0 && cssomCleanup) cssomCleanup();
}

export function resetRuntimeGuards() {
  const stops = activeGuards.splice(0);
  guardsBySpecId.clear();
  pendingBackstops.length = 0;
  guardFlushers.length = 0;
  guardKickers.length = 0;
  backstopsPaused = false;
  cssomWatchCount = 0;
  cssomGen = 0;
  mutationSeq = 0;
  sampleRoundRobin = 0;
  lastFailNode = null;
  keySeq = 0;
  runtimeStats.undos = 0;
  runtimeStats.attributions = 0;
  runtimeStats.ticksRan = 0;
  runtimeStats.ticksSkipped = 0;
  runtimeStats.tickMsMax = 0;
  runtimeStats.lastAttributions = [];
  for (const stop of stops) {
    try {
      stop();
    } catch {
      /* test isolation */
    }
  }
  uninstallPrototypePatches();
  releaseKeyWatch();
  installClickWatch();
  ensureKeyWatch();
  if (typeof window !== "undefined") window.__LIFT_FAIL_OPEN__ = [];
}

export function getRuntimeStats() {
  return {
    undos: runtimeStats.undos,
    attributions: runtimeStats.attributions,
    ticksRan: runtimeStats.ticksRan,
    ticksSkipped: runtimeStats.ticksSkipped,
    tickMsMax: runtimeStats.tickMsMax,
    lastAttributions: runtimeStats.lastAttributions.slice(),
  };
}

function recordFailOpen(reason, specId) {
  const detail = { reason, specId, at: Date.now() };
  if (typeof window === "undefined") return;
  window.__LIFT_FAIL_OPEN__ = window.__LIFT_FAIL_OPEN__ || [];
  window.__LIFT_FAIL_OPEN__.push(detail);
  window.dispatchEvent(new CustomEvent("lift:fail-open", { detail }));
}

function testHooksAllowed() {
  if (typeof location === "undefined") return false;
  try {
    const host = String(location.hostname || "").toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") return false;
    return new URLSearchParams(location.search).get("lift_bot") === "1";
  } catch {
    return false;
  }
}

function recordsTouchSnapshots(records, snapshots) {
  if (!records || records.length === 0) return snapshots;
  const snapByEl = new Set();
  for (const snap of snapshots) snapByEl.add(snap.el);
  const related = new Set();
  for (const rec of records) {
    const nodes = [];
    if (rec.target && rec.target.nodeType === 1) nodes.push(rec.target);
    for (const node of rec.addedNodes || []) {
      if (node && node.nodeType === 1) nodes.push(node);
    }
    for (const node of nodes) {
      let cur = node;
      while (cur && cur.nodeType === 1) {
        if (snapByEl.has(cur)) related.add(cur);
        cur = cur.parentElement;
      }
    }
  }
  if (related.size === 0) return [];
  return snapshots.filter((snap) => {
    const live = liveSuccessor(snap.el) || (snap.el.isConnected ? snap.el : null);
    if (!live) return true;
    return related.has(live) || related.has(snap.el);
  });
}

function runGuardCheck(root, spec, snapshots, records, opts) {
  const skipCoverage = Boolean(opts && opts.skipCoverage);
  const skipBy = opts && opts.skipBy;
  const onlyNode = opts && opts.onlyNode;
  const guardOpts = { skipBy, onlyNode };
  for (const op of spec.ops) {
    if (op.op !== "setAttribute" || op.name !== "alt" || op.value !== "") continue;
    const { el } = queryOne(root, op.selector);
    const before = snapshots.find(s => s.el === el);
    if (before?.name && el?.getAttribute("alt") === "" && !redundantControlImage(el, before.name)) {
      lastFailNode = el;
      return "lost redundant alt evidence";
    }
  }
  return withRectCache(() => {
    const contrastErr = specContrastError(root, spec, "guard", records, guardOpts);
    if (contrastErr) return contrastErr;
    if (!skipCoverage) {
      const extra = addedFocusablesFromRecords(records);
      const coverErr = overlayCoverageViolation(root, spec, snapshots, extra, "guard", guardOpts);
      if (coverErr) return coverErr;
    }
    const subset = recordsTouchSnapshots(records, snapshots);
    return monotonicityViolation(root, subset, guardOpts);
  });
}

function isCapacityGuardError(err) {
  return (
    err === "too many matches" ||
    err === "too many descendants" ||
    err === "too many watched nodes"
  );
}

function isContrastPredicate(err) {
  return (
    err === "contrast is not allowlisted" ||
    err === "background is not allowlisted" ||
    err === "target is not allowlisted" ||
    err === "size change is not allowlisted" ||
    err === "text-decoration is not allowlisted" ||
    err === "outline is not allowlisted"
  );
}

function isGeometryPredicate(err) {
  return err === "lost hit target" || err === "clipped by overflow" || err === "lost visibility";
}

function nodeGeometryPersists(el, snapshots, err) {
  if (!el) return true;
  const before = (snapshots || []).find((s) => s.el === el || liveSuccessor(s.el) === el);
  if (err === "lost visibility") {
    return Boolean(before && before.visible && !isRenderedVisible(el));
  }
  if (err === "clipped by overflow") {
    return Boolean(before && !before.clipped && isOverflowClipped(el));
  }
  if (err === "lost hit target") {
    if (!inViewport(el)) return false;
    return !hitIsSelfOrDescendant(el, hitTargetAtCenter(el));
  }
  return true;
}

function recheckGuardPredicate(root, spec, snapshots, records, err, skipCoverage, node) {
  const only = { onlyNode: node || lastFailNode };
  return withRectCache(() => {
    if (err === "covered control") {
      if (skipCoverage) return null;
      const extra = addedFocusablesFromRecords(records);
      return overlayCoverageViolation(root, spec, snapshots, extra, "guard", only);
    }
    if (isContrastPredicate(err)) return specContrastError(root, spec, "guard", records, only);
    if (isGeometryPredicate(err)) {
      return nodeGeometryPersists(node || lastFailNode, snapshots, err) ? err : null;
    }
    const subset = recordsTouchSnapshots(records, snapshots);
    return monotonicityViolation(root, subset, only);
  });
}

function rebaselineSnapshots(root, spec, snapshots, onlyNodes) {
  for (const snap of snapshots) {
    const live = liveSuccessor(snap.el) || (snap.el.isConnected ? snap.el : null);
    if (onlyNodes) {
      const hit = (live && onlyNodes.has(live)) || onlyNodes.has(snap.el);
      if (!hit) continue;
    }
    if (!live) {
      snap.focusable = false;
      snap.visible = false;
      snap.hitOk = false;
      continue;
    }
    const next = snapshotA11y(live);
    Object.assign(snap, next);
  }
  attachOverlayHits(root, spec, snapshots);
}

function nameWithoutOurAttributes(el, spec) {
  if (!el) return "";
  const ourLabel = spec.ops.some(
    (op) =>
      op.op === "setAttribute" &&
      (String(op.name).toLowerCase() === "aria-label" ||
        String(op.name).toLowerCase() === "aria-labelledby"),
  );
  if (ourLabel) return visibleText(el);
  return accessibleName(el);
}

function originalTextWouldViolate(root, el, spec, snapshots, err) {
  for (const op of spec.ops || []) {
    if (op.op !== "insertHTML") continue;
    const mount = findMount(root, mountKeyFor(op));
    if (mount && el && (mount === el || (mount.contains && mount.contains(el)))) return false;
  }
  const setTextOp = (spec.ops || []).some((op) => op.op === "setText");
  const snap = (snapshots || []).find((s) => s.el === el || liveSuccessor(s.el) === el);
  if (setTextOp && snap) {
    const origVis = snap.visibleText || "";
    const origName = snap.name || origVis;
    if (err === "lost visible name") return Boolean(origVis && !nameContainsVisible(origName, origVis));
    if (err === "lost name") return !origName;
  }
  if (err === "lost visible name") {
    const vis = visibleText(el);
    const without = nameWithoutOurAttributes(el, spec);
    return Boolean(vis && !nameContainsVisible(without, vis));
  }
  if (err === "lost name") {
    const without = nameWithoutOurAttributes(el, spec);
    return !without;
  }
  return true;
}

function withSheetsDisabled(root, spec, fn, node) {
  const doc = docOf(root);
  const sheets = specStyleElements(root, spec);
  const prev = sheets.map((style) => Boolean(style.disabled));
  const before = snapshotScroll(doc, node || lastFailNode);
  for (const style of sheets) setSheetDisabled(style, true);
  const mid = snapshotScroll(doc, node || lastFailNode);
  const toggleMoved = scrollSnapshotChanged(before, mid);
  try {
    return fn();
  } finally {
    sheets.forEach((style, i) => setSheetDisabled(style, prev[i]));
    if (toggleMoved) restoreScrollSnapshot(before);
  }
}

function nodeStyleSig(el) {
  if (!el || el.nodeType !== 1) return "";
  const style = getComputedStyle(el);
  const bg = effectiveBackgroundRgb(el);
  return `${style.color}|${bg ? bg.join(",") : ""}|${style.fontSize}|${style.fontWeight}`;
}

function cachePageVerdict(node, predicate) {
  if (!node || !predicate) return;
  if (isGeometryPredicate(predicate) || predicate === "covered control") return;
  let map = pageVerdicts.get(node);
  if (!map) {
    map = new Map();
    pageVerdicts.set(node, map);
  }
  map.set(predicate, { gen: cssomGen, sig: nodeStyleSig(node) });
}

function hasFreshPageVerdict(node, predicate) {
  if (!node || !predicate) return false;
  const entry = pageVerdicts.get(node)?.get(predicate);
  if (!entry) return false;
  if (entry.gen !== cssomGen) return false;
  return entry.sig === nodeStyleSig(node);
}

function recordsTouchNode(records, node) {
  if (!node || !records || records.length === 0) return false;
  for (const rec of records) {
    const nodes = [];
    if (rec.target && rec.target.nodeType === 1) nodes.push(rec.target);
    for (const added of rec.addedNodes || []) {
      if (added && added.nodeType === 1) nodes.push(added);
    }
    for (const start of nodes) {
      if (start === node) return true;
      if (typeof start.contains === "function" && start.contains(node)) return true;
      let cur = start;
      while (cur && cur.nodeType === 1) {
        if (cur === node) return true;
        cur = cur.parentElement;
      }
    }
  }
  return false;
}

function attributeGuardViolation(root, spec, snapshots, records, undos, err) {
  if (err === "lost redundant alt evidence") {
    undoAll(undos);
    return "spec";
  }
  if (isCapacityGuardError(err)) {
    return "page";
  }
  const node = lastFailNode;
  if (hasFreshPageVerdict(node, err) && !recordsTouchNode(records, node)) {
    return "page";
  }
  runtimeStats.attributions += 1;
  let persists = true;
  try {
    if (err === "lost visible name" || err === "lost name") {
      persists = originalTextWouldViolate(root, node, spec, snapshots, err);
    } else if (isContrastPredicate(err) || err === "covered control" || isGeometryPredicate(err)) {
      persists = Boolean(
        withSheetsDisabled(
          root,
          spec,
          () => recheckGuardPredicate(root, spec, snapshots, records, err, false, node),
          node,
        ),
      );
    } else {
      persists = true;
    }
  } catch {
    persists = true;
  }
  const verdict = persists ? "page" : "spec";
  runtimeStats.lastAttributions.push({
    id: (node && node.id) || "",
    predicate: err,
    verdict,
  });
  if (runtimeStats.lastAttributions.length > 8) runtimeStats.lastAttributions.shift();
  if (persists) {
    cachePageVerdict(node, err);
    return "page";
  }
  undoAll(undos);
  return "spec";
}

function observeOptions() {
  return { childList: true, subtree: true, attributes: true };
}

function installMutationGuard(root, spec, snapshots, undos) {
  const doc = docOf(root);
  if (!doc || typeof MutationObserver !== "function") return () => {};
  let timer = null;
  let burstStart = 0;
  let stopped = false;
  let queued = [];
  let queuedReason = "mutation";
  let lastFp = pageFingerprint(doc, root, spec);
  let lastGeom = overlayGeometryKey(root, spec);
  let intervalN = 0;
  let lastScrollAt = 0;
  let deferStartedAt = 0;
  const view = doc.defaultView;
  const onScroll = () => {
    lastScrollAt = Date.now();
  };
  if (view && typeof view.addEventListener === "function") {
    view.addEventListener("scroll", onScroll, { capture: true, passive: true });
  }
  const media =
    view && typeof view.matchMedia === "function"
      ? view.matchMedia("(prefers-color-scheme: dark)")
      : null;

  const run = (records, reason) => {
    if (stopped) return;
    const now = Date.now();
    if (now - lastScrollAt < 150 && deferStartedAt && now - deferStartedAt < 500) {
      schedule(records, reason);
      return;
    }
    deferStartedAt = 0;
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    runtimeStats.ticksRan += 1;
    observer.disconnect();
    if (media && media.removeEventListener) {
      try {
        media.removeEventListener("change", onMedia);
      } catch {
        /* ignore */
      }
    }
    const geom = overlayGeometryKey(root, spec);
    const skipCoverage = reason === "interval" && geom === lastGeom;
    lastGeom = geom;
    lastFp = pageFingerprint(doc, root, spec);
    const skipBy = new Map();
    const pageNodes = new Set();
    let hitCap = false;
    for (let i = 0; i < 32; i += 1) {
      const err = runGuardCheck(root, spec, snapshots, records, { skipCoverage, skipBy });
      if (!err) break;
      const node = lastFailNode;
      const cause = attributeGuardViolation(root, spec, snapshots, records, undos, err);
      if (cause === "spec") {
        recordFailOpen(err, spec.id);
        stop();
        return;
      }
      if (!node) break;
      const already = skipBy.get(node);
      if (already && already.has(err)) break;
      if (!already) skipBy.set(node, new Set());
      skipBy.get(node).add(err);
      pageNodes.add(node);
      if (i === 31) hitCap = true;
    }
    if (pageNodes.size) rebaselineSnapshots(root, spec, snapshots, pageNodes);
    const dt = typeof performance !== "undefined" ? performance.now() - t0 : 0;
    if (dt > runtimeStats.tickMsMax) runtimeStats.tickMsMax = dt;
    if (hitCap && !stopped) schedule([], "cap");
    startObserving();
  };

  const schedule = (records, reason) => {
    if (stopped) return;
    queued = queued.concat(records || []);
    if (reason) queuedReason = reason;
    const now = Date.now();
    if (!deferStartedAt) deferStartedAt = now;
    if (backstopsPaused) return;
    if (!burstStart) burstStart = now;
    if (timer) clearTimeout(timer);
    const elapsed = now - burstStart;
    const delay = Math.max(0, Math.min(32, GUARD_MAX_WAIT_MS - elapsed));
    timer = setTimeout(() => {
      timer = null;
      burstStart = 0;
      const batch = queued;
      const why = queuedReason;
      queued = [];
      queuedReason = "mutation";
      run(batch, why);
    }, delay);
  };
  const flushQueued = () => {
    if (stopped || backstopsPaused) return;
    if (timer) clearTimeout(timer);
    timer = null;
    burstStart = 0;
    if (queued.length === 0) return;
    const batch = queued;
    const why = queuedReason;
    queued = [];
    queuedReason = "mutation";
    run(batch, why);
  };
  const kick = (reason) => {
    if (stopped || backstopsPaused) return;
    if (reason === "interval" || reason === "resize" || reason === "visibility") {
      if (reason === "interval") intervalN += 1;
      const fp = pageFingerprint(doc, root, spec);
      const force = reason === "interval" && intervalN % 10 === 0;
      if (!force && fp === lastFp) {
        runtimeStats.ticksSkipped += 1;
        return;
      }
      lastFp = fp;
    }
    schedule([], reason || "interval");
  };
  guardFlushers.push(flushQueued);
  guardKickers.push(kick);

  const observer = new MutationObserver((records) => {
    mutationSeq += 1;
    schedule(records, "mutation");
  });
  const onMedia = () => {
    cssomGen += 1;
    schedule([], "media");
  };

  const startObserving = () => {
    if (stopped) return;
    const node = doc.documentElement || root;
    try {
      observer.observe(node, observeOptions());
    } catch {
      /* closed document */
    }
    if (media && media.addEventListener) {
      try {
        media.addEventListener("change", onMedia);
      } catch {
        /* ignore */
      }
    }
  };

  const stop = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (view && typeof view.removeEventListener === "function") {
      view.removeEventListener("scroll", onScroll, true);
    }
    observer.disconnect();
    const fi = guardFlushers.indexOf(flushQueued);
    if (fi >= 0) guardFlushers.splice(fi, 1);
    const ki = guardKickers.indexOf(kick);
    if (ki >= 0) guardKickers.splice(ki, 1);
    releaseCssomWatch();
    if (media && media.removeEventListener) {
      try {
        media.removeEventListener("change", onMedia);
      } catch {
        /* ignore */
      }
    }
    removeGuard(stop);
    if (activeGuards.length === 0) {
      releaseKeyWatch();
      uninstallPrototypePatches();
    }
  };

  installClickWatch();
  ensureKeyWatch();
  ensureCssomWatch();
  startObserving();
  return stop;
}

function finishApply(scope, spec, snapshots, undos, opsStatus) {
  const contrastErr = withRectCache(() => specContrastError(scope, spec, "apply"));
  if (contrastErr) {
    hardUndoAll(scope, spec, undos);
    return { ok: false, error: contrastErr, ops: opsStatus };
  }
  const monoErr = monotonicityViolation(scope, snapshots);
  if (monoErr) {
    hardUndoAll(scope, spec, undos);
    return { ok: false, error: monoErr, ops: opsStatus };
  }
  const coverErr = withRectCache(() => overlayCoverageViolation(scope, spec, snapshots, null, "apply"));
  if (coverErr) {
    hardUndoAll(scope, spec, undos);
    return { ok: false, error: coverErr, ops: opsStatus };
  }
  const existing = guardsBySpecId.get(spec.id);
  if (undos.length === 0 && existing) {
    return { ok: true, ops: opsStatus };
  }
  const merged = [...(existing && existing.undos ? existing.undos : []), ...undos];
  if (existing) {
    try {
      existing.stop();
    } catch {
      /* replace */
    }
  }
  const stopGuard = installMutationGuard(scope, spec, snapshots, merged);
  activeGuards.push(stopGuard);
  guardsBySpecId.set(spec.id, { stop: stopGuard, undos: merged });
  return {
    ok: true,
    ops: opsStatus,
    undo() {
      // Revoke exactly this transaction; never undo a newer transaction with the same id.
      if (guardsBySpecId.get(spec.id)?.stop !== stopGuard) return;
      stopGuard();
      guardsBySpecId.delete(spec.id);
      hardUndoAll(scope, spec, merged);
    },
  };
}

function flushPendingBackstops() {
  const pending = pendingBackstops.splice(0);
  for (const item of pending) {
    const result = finishApply(item.scope, item.spec, item.snapshots, item.undos, item.opsStatus);
    if (!result.ok) recordFailOpen(result.error, item.spec.id);
  }
}

export function setTestBackstopsPaused(paused) {
  if (!testHooksAllowed()) return false;
  backstopsPaused = Boolean(paused);
  if (!backstopsPaused) {
    flushPendingBackstops();
    for (const flush of [...guardFlushers]) flush();
    kickAllGuards("flush");
  }
  return true;
}

/** Apply a validated spec. On throw or a required-selector miss, undo so the page is untouched. */
export function applyPatchSpec(input, root) {
  const opsStatus = [];
  try {
    const parsed = parsePatchSpec(input);
    if (!parsed.ok) return { ok: false, error: parsed.error, ops: opsStatus };
    const scope = root ?? (typeof document === "undefined" ? null : document);
    if (!scope) return { ok: false, error: "no document", ops: opsStatus };
    if (parsed.spec.scope) {
      const loc = docOf(scope)?.location;
      if (
        !loc ||
        loc.pathname !== parsed.spec.scope.pathname ||
        loc.search !== parsed.spec.scope.search
      ) {
        return { ok: false, error: "URL scope mismatch", ops: opsStatus };
      }
    }
    const keyboardOps = parsed.spec.ops.filter(o =>
      ["promoteToControl", "makeFocusable", "bindEnterToClick"].includes(o.op) ||
      (o.op === "setAttribute" && (o.name === "role" && INTERACTIVE_ROLES.has(o.value) || o.name === "tabindex" && o.value === "0")));
    const keyboardNodes = new Set(scope.querySelectorAll('[data-lift-promoted],[data-lift-focusable],[data-lift-enter],[data-lift-keyboard]'));
    for (const op of keyboardOps) {
      const found = queryOne(scope, op.selector);
      if (found.el) keyboardNodes.add(found.el);
    }
    if (keyboardNodes.size > 10) return { ok: false, error: "keyboard repair page cap exceeded", ops: [] };
    ensureKeyWatch();
    installClickWatch();
    const collected = collectWatchElements(scope, parsed.spec);
    if (collected.error) return { ok: false, error: collected.error, ops: opsStatus };
    const snapshots = attachOverlayHits(
      scope,
      parsed.spec,
      collected.elements.map(snapshotA11y),
    );
    const undos = [];
    try {
      for (let i = 0; i < parsed.spec.ops.length; i++) {
        const op = parsed.spec.ops[i];
        const result = applyOp(scope, op, i);
        if (result.status === "miss") {
          hardUndoAll(scope, parsed.spec, undos);
          return { ok: false, error: result.error, ops: opsStatus };
        }
        if (result.status === "applied") {
          undos.push({ undo: result.undo, redo: result.redo });
          opsStatus.push({ op: op.op, status: "applied" });
        } else {
          opsStatus.push({ op: op.op, status: "noop" });
        }
      }
      if (backstopsPaused && testHooksAllowed()) {
        pendingBackstops.push({
          scope,
          spec: parsed.spec,
          snapshots,
          undos,
          opsStatus,
        });
        return { ok: true, ops: opsStatus, paused: true };
      }
      return finishApply(scope, parsed.spec, snapshots, undos, opsStatus);
    } catch (err) {
      hardUndoAll(scope, parsed.spec, undos);
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        ops: opsStatus,
      };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      ops: opsStatus,
    };
  }
}

if (typeof window !== "undefined") {
  window.LiftRuntime = {
    applyPatchSpec,
    validatePatchSpec,
    setTestBackstopsPaused,
    getRuntimeStats,
  };
  Object.defineProperty(window.LiftRuntime, "resetRuntimeGuards", {
    enumerable: true,
    get() {
      if (!testHooksAllowed()) return undefined;
      return resetRuntimeGuards;
    },
  });
}
