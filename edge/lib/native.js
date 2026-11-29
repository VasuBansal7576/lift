import { parsePatchSpec } from "../../runtime/patch-rules.js";
import { parsePolicy } from "./csp.js";
import { serializeCss } from "../../runtime/css-typed.js";
const hex = (bytes) =>
  [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
export const canonical = (value) => {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
};
export async function sha256(value) {
  const bytes =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}
export async function specHash(spec) {
  const parsed = parsePatchSpec(spec);
  if (!parsed.ok) throw new Error("native-spec-invalid");
  const normalized = {
    ...parsed.spec,
    ops: parsed.spec.ops.map((op) => {
      if (op.op !== "injectCSS") return op;
      const { css, ...rest } = op;
      return rest;
    }),
  };
  return sha256(canonical(normalized));
}
export async function nativeBindingHash(bundle) {
  return sha256(
    canonical({
      version: bundle.version,
      origin: bundle.origin,
      pathname: bundle.pathname,
      search: bundle.search,
      specDigest: bundle.specDigest,
      htmlDigest: bundle.htmlDigest,
      csp: bundle.csp,
      staticDocument: bundle.staticDocument,
      staticCssDigest: bundle.staticCssDigest,
      plan: bundle.plan,
    }),
  );
}
const attrs = (el) => [...el.attributes].sort(([a], [b]) => a.localeCompare(b));
const normalized = (text) => text.replace(/\s+/g, " ").trim();
// Compiler emits only body-anchored positional paths or document metadata roots.
const safeSelector = (selector) =>
  typeof selector === "string" &&
  /^(?:html|head|body)(?: > [a-z][a-z0-9-]*:nth-child\([1-9][0-9]{0,4}\))*$/.test(
    selector,
  );
export async function validateNativeBundle(
  bundle,
  spec,
  url,
  html,
  requireGate = true,
  csp = "",
) {
  const parsed = parsePatchSpec(spec);
  if (!parsed.ok) throw new Error("native-spec-invalid");
  const u = new URL(url);
  if (
    !bundle ||
    bundle.version !== 1 ||
    bundle.origin !== u.origin ||
    bundle.pathname !== u.pathname ||
    bundle.search !== u.search
  )
    throw new Error("native-scope");
  if (
    bundle.specDigest !== (await specHash(spec)) ||
    bundle.htmlDigest !== (await sha256(html))
  )
    throw new Error("native-input-changed");
  if (bundle.csp !== csp) throw new Error("native-csp-changed");
  if (
    requireGate &&
    (!bundle.gate?.passed ||
      bundle.gate.specDigest !== bundle.specDigest ||
      bundle.gate.htmlDigest !== bundle.htmlDigest ||
      bundle.gate.planDigest !== (await sha256(canonical(bundle.plan))) ||
      bundle.gate.bindingDigest !== (await nativeBindingHash(bundle)))
  )
    throw new Error("native-gate");
  if (!Array.isArray(bundle.plan) || bundle.plan.length > 50)
    throw new Error("native-plan");
  const indices = new Set();
  for (const binding of bundle.plan) {
    if (!Number.isInteger(binding.index) || indices.has(binding.index))
      throw new Error("native-duplicate-op");
    indices.add(binding.index);
    const op = parsed.spec.ops[binding.index];
    if (
      !op ||
      !["setAttribute", "injectCSS"].includes(op.op) ||
      !Array.isArray(binding.targets) ||
      binding.targets.length > 20
    )
      throw new Error("native-op");
    if (
      op.op === "setAttribute" &&
      (!["lang", "alt", "aria-label"].includes(op.name) ||
        binding.targets.length !== 1)
    )
      throw new Error("native-attribute");
    if (
      op.op === "setAttribute" &&
      op.name === "aria-label" &&
      !op.value.trim()
    )
      throw new Error("native-label-required");
    if (
      op.op === "setAttribute" &&
      op.name === "lang" &&
      !/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(op.value)
    )
      throw new Error("native-lang");
    if (
      op.op === "setAttribute" &&
      op.name === "alt" &&
      (!op.value || binding.targets[0]?.tag !== "img")
    )
      throw new Error("native-alt-requires-guard");
    if (op.op === "injectCSS") {
      if (
        parsed.spec.ops.some(
          (other) => !["setAttribute", "injectCSS"].includes(other.op),
        )
      )
        throw new Error("native-css-behaviour-guard-required");
      // CSS requires a script-free, self-contained, state-independent document.
      // It stays in the guarded client path when this conservative contract cannot be met.
      if (!/^[a-f0-9]{64}$/.test(bundle.staticCssDigest || ""))
        throw new Error("native-css-unverified");
      if (
        !bundle.staticDocument ||
        /<script\b|\son[a-z]+\s*=|javascript:|<iframe\b|<object\b|<embed\b|<animate|<set\b|@import|@media|@supports|@container|:hover|:focus|:active|:checked|:target|:valid|:invalid|:disabled|:enabled|:visited|:has\(|animation(?:-[a-z-]+)?\s*:|transition(?:-[a-z-]+)?\s*:/i.test(
          html,
        )
      )
        throw new Error("native-css-dynamic-document");
      if (
        binding.targets.some(
          (t) =>
            !/(?:^|;)\s*background(?:-color)?\s*:\s*(?:#[a-f0-9]{3}(?:[a-f0-9]{3})?|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))\s*(?:!important)?\s*(?:;|$)/i.test(
              t.attributes?.find((a) => a[0] === "style")?.[1] || "",
            ),
        )
      )
        throw new Error("native-css-explicit-background-required");
      if (
        op.rules.length !== binding.targets.length ||
        op.rules.some(
          (r) =>
            r.selector.state ||
            r.declarations.some((d) => d.property !== "color"),
        )
      )
        throw new Error("native-css-guard-required");
    }
    for (const target of binding.targets) {
      if (
        !safeSelector(target.selector) ||
        typeof target.tag !== "string" ||
        !Array.isArray(target.attributes) ||
        !(
          typeof target.text === "string" ||
          (target.text === null &&
            target.tag === "html" &&
            op.op === "setAttribute" &&
            op.name === "lang")
        )
      )
        throw new Error("native-target");
      if (
        target.attributes.length > 100 ||
        (target.text?.length || 0) > 20000 ||
        target.attributes.some(
          (a) =>
            !Array.isArray(a) ||
            a.length !== 2 ||
            !a.every((x) => typeof x === "string"),
        )
      )
        throw new Error("native-target-budget");
    }
  }
  for (const [index, op] of parsed.spec.ops.entries())
    if (["setAttribute", "injectCSS"].includes(op.op) && !indices.has(index))
      throw new Error("native-unhandled-declarative-op");
  return parsed.spec;
}
/** Two buffered HTMLRewriter passes: validate every unique binding, then mutate atomically.
 * Never stream a possibly truncated partial repair to the visitor. */
function inlineStyleAllowed(policy) {
  return String(policy || "")
    .split(",")
    .every((chunk) => {
      const { map } = parsePolicy(chunk),
        tokens =
          map.get("style-src-elem") ||
          map.get("style-src") ||
          map.get("default-src");
      return (
        !tokens ||
        (tokens.includes("'unsafe-inline'") &&
          !tokens.some((t) => /^'(?:nonce-|sha(?:256|384|512)-)/.test(t)))
      );
    });
}
export async function rewriteNative(
  html,
  bundle,
  spec,
  url,
  { requireGate = true, csp = "" } = {},
) {
  if (typeof HTMLRewriter !== "function")
    throw new Error("native-runtime-unavailable");
  const clean = await validateNativeBundle(
    bundle,
    spec,
    url,
    html,
    requireGate,
    csp,
  );
  const checks = [],
    policies = [csp];
  let headCount = 0,
    externalStyles = false,
    badEncoding = false;
  let verify = new HTMLRewriter()
    .on("head", {
      element() {
        headCount++;
      },
    })
    .on("meta", {
      element(el) {
        if (
          (el.getAttribute("http-equiv") || "").toLowerCase() ===
          "content-security-policy"
        )
          policies.push(el.getAttribute("content") || "");
        const charset =
          el.getAttribute("charset") ||
          ((el.getAttribute("http-equiv") || "").toLowerCase() ===
          "content-type"
            ? (el.getAttribute("content") || "").match(
                /charset\s*=\s*([a-z0-9-]+)/i,
              )?.[1]
            : "");
        if (charset && !/^(?:utf-?8|us-ascii)$/i.test(charset))
          badEncoding = true;
      },
    })
    .on("link", {
      element(el) {
        if (
          (el.getAttribute("rel") || "")
            .toLowerCase()
            .split(/\s+/)
            .includes("stylesheet")
        )
          externalStyles = true;
      },
    });
  for (const binding of bundle.plan)
    for (const target of binding.targets) {
      const state = { count: 0, text: "" };
      checks.push({ state, target });
      verify = verify.on(target.selector, {
        element(el) {
          state.count++;
          if (el.tagName !== target.tag) throw new Error("native-target-tag");
          if (canonical(attrs(el)) !== canonical(target.attributes))
            throw new Error("native-target-attributes-" + binding.index);
        },
        text(chunk) {
          if (target.text === null) return;
          state.text += chunk.text;
          if (state.text.length > 20000)
            throw new Error("native-target-budget");
        },
      });
    }
  await verify.transform(new Response(html)).arrayBuffer();
  if (
    checks.some(
      ({ state, target }) =>
        state.count !== 1 ||
        (target.text !== null &&
          normalized(state.text) !== normalized(target.text)),
    )
  )
    throw new Error("native-target-mismatch");
  if (badEncoding) throw new Error("native-encoding");
  const hasCss = bundle.plan.some((b) => clean.ops[b.index].op === "injectCSS");
  if (hasCss && (externalStyles || !policies.every(inlineStyleAllowed)))
    throw new Error("native-css-policy");
  const css = [];
  let rewrite = new HTMLRewriter();
  for (const binding of bundle.plan) {
    const op = clean.ops[binding.index];
    if (op.op === "setAttribute")
      rewrite = rewrite.on(binding.targets[0].selector, {
        element(el) {
          el.setAttribute(op.name, op.value);
        },
      });
    else
      for (const [i, target] of binding.targets.entries()) {
        // Values come only from the typed parser. Selector paths are compiler-owned integers/tags.
        const declaration = serializeCss([
          { ...op.rules[i], selector: { tag: "span" } },
        ]).replace(/^span\s*/, "");
        css.push(target.selector + " " + declaration);
      }
  }
  if (css.length) {
    if (headCount !== 1) throw new Error("native-head-required");
    rewrite = rewrite.on("head", {
      element(el) {
        el.append('<style data-lift-native="1">' + css.join(" ") + "</style>", {
          html: true,
        });
      },
    });
  }
  const output = await rewrite.transform(new Response(html)).text();
  return {
    html: output,
    spec: {
      ...clean,
      ops: clean.ops.filter((_, i) => !bundle.plan.some((b) => b.index === i)),
    },
    nativeOps: bundle.plan.length,
  };
}
