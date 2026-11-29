import { contextualName, imageName, improveContrast } from "./rules.ts";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  statSync,
} from "node:fs";
import { dirname } from "node:path";
import type { PatchOp, PatchSpec } from "../shared/patch-spec.ts";
import type {
  ElementEvidence,
  FixerConfig,
  PatchEvidence,
  ScanSnapshot,
} from "./types.ts";
// Cache recipes, never text, CSS values, selectors, class tokens or photo descriptions.
export type Recipe =
  | { kind: "attribute"; name: "aria-label" | "alt"; source: string }
  | { kind: "css"; properties: string[] };
interface Entry {
  signature: string;
  rule: string;
  recipe: Recipe;
  gated: {
    sourceOrigin: string;
    specDigest: string;
    configDigest: string;
    at: string;
  };
}
export interface FingerprintLibrary {
  version: 1;
  entries: Entry[];
}
export interface FingerprintMatches {
  algorithm: string;
  eligible: number;
  hits: number;
  crossOriginHits: number;
  matchedOps: PatchOp[];
  signatures: string[];
  lookupMs: number;
  libraryDigest: string;
}
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const rules = new Set([
  "label",
  "button-name",
  "link-name",
  "select-name",
  "image-alt",
  "color-contrast",
]);
export const SIGNATURE_ALGORITHM = "semantic-structure-v2";
const nativeRole = (tag: string, type?: string) =>
  tag === "a"
    ? "link"
    : tag === "button"
      ? "button"
      : tag === "img"
        ? "image"
        : tag === "select"
          ? "combobox"
          : tag === "textarea"
            ? "textbox"
            : tag === "input"
              ? ["checkbox", "radio"].includes(type || "")
                ? type!
                : ["button", "submit", "reset", "image"].includes(type || "")
                  ? "button"
                  : type === "range"
                    ? "slider"
                    : type === "number"
                      ? "spinbutton"
                      : type === "search"
                        ? "searchbox"
                        : "textbox"
              : /^h[1-6]$/.test(tag)
                ? "heading"
                : tag === "nav"
                  ? "navigation"
                  : tag === "footer"
                    ? "contentinfo"
                    : tag === "main"
                      ? "main"
                      : "";
const semanticAttributes = new Set([
  "alt",
  "title",
  "placeholder",
  "aria-label",
  "aria-labelledby",
  "aria-describedby",
  "aria-hidden",
  "disabled",
  "required",
  "checked",
  "href",
  "src",
]);
export function fingerprint(
  e: ElementEvidence,
  rule: string,
): string | undefined {
  if (!e.structure || !rules.has(rule)) return;
  const s = e.structure;
  // Layout wrappers, style/class/id/data attributes and their literals do not define a barrier.
  // Fresh binders and runtime/full-page gates resolve all context-dependent meaning and paint.
  const shape = {
    tag: s.tag,
    role: s.role || nativeRole(s.tag, s.inputType),
    inputType: s.inputType || null,
    attributes: s.attributes
      .filter((a) => semanticAttributes.has(a.split(":")[0]))
      .sort(),
    children: s.children
      .filter(
        (n) =>
          n.role ||
          [
            "a",
            "button",
            "input",
            "select",
            "textarea",
            "img",
            "label",
            "summary",
          ].includes(n.tag),
      )
      .map((n) => ({ tag: n.tag, role: n.role || nativeRole(n.tag) })),
  };
  return hash({ algorithm: SIGNATURE_ALGORITHM, rule, shape });
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
function recipe(
  op: PatchOp,
  e: ElementEvidence,
  evidence: PatchEvidence[],
): Recipe | undefined {
  if (
    op.op === "setAttribute" &&
    op.selector === e.selector &&
    ["aria-label", "alt"].includes(op.name)
  ) {
    const source = evidence.find(
      (p) =>
        p.selector === e.selector &&
        p.attribute === op.name &&
        p.value === op.value,
    )?.source;
    // A structural match cannot transfer image semantics or inferred identity.
    if (
      !source ||
      /model|unverified|filename|identifier|icon semantics|destination/i.test(
        source,
      )
    )
      return;
    if (
      op.name === "alt" &&
      !["visible figcaption", "image title"].includes(source) &&
      !source.startsWith("decorative:")
    )
      return;
    if (
      op.name === "aria-label" &&
      ![
        "author title",
        "placeholder",
        "adjacent visible context",
        "author title and visible text",
      ].includes(source)
    )
      return;
    return { kind: "attribute", name: op.name as "aria-label" | "alt", source };
  }
  if (op.op === "injectCSS" && op.rules.length === 1 && e.css) {
    const { state, ...selector } = op.rules[0].selector;
    if (!same(selector, e.css)) return;
    const properties = op.rules[0].declarations.map((d) => d.property).sort();
    if (properties.every((p) => p === "color"))
      return { kind: "css", properties };
  }
}
export function readLibrary(path: string): FingerprintLibrary {
  if (!existsSync(path)) return { version: 1, entries: [] };
  if (statSync(path).size > 8 * 1024 * 1024)
    throw new Error("Fingerprint library exceeds byte budget");
  const raw = JSON.parse(readFileSync(path, "utf8"));
  if (
    raw.version !== 1 ||
    !Array.isArray(raw.entries) ||
    raw.entries.length > 10000
  )
    throw new Error("Unsupported fingerprint library");
  const valid = raw.entries.every(
    (e: Entry) =>
      /^[a-f0-9]{64}$/.test(e.signature) &&
      rules.has(e.rule) &&
      e.recipe &&
      ((e.recipe.kind === "css" && same(e.recipe.properties, ["color"])) ||
        (e.recipe.kind === "attribute" &&
          ["aria-label", "alt"].includes(e.recipe.name) &&
          typeof e.recipe.source === "string" &&
          e.recipe.source.length <= 200)) &&
      e.gated &&
      /^[a-f0-9]{64}$/.test(e.gated.specDigest) &&
      /^[a-f0-9]{64}$/.test(e.gated.configDigest),
  );
  if (!valid) throw new Error("Invalid fingerprint library entries");
  return raw;
}
export function matchFingerprints(
  scan: ScanSnapshot,
  ops: PatchOp[],
  evidence: PatchEvidence[],
  library: FingerprintLibrary,
  origin?: string,
): FingerprintMatches {
  const start = performance.now(),
    matched = new Set<PatchOp>(),
    signatures = new Set<string>();
  let eligible = 0,
    crossOriginHits = 0;
  const index = new Map<string, Entry[]>();
  for (const entry of library.entries) {
    const list = index.get(entry.signature) || [];
    list.push(entry);
    index.set(entry.signature, list);
  }
  // Origin is provenance only: matching depends exclusively on signature + recipe.
  for (const e of scan.elements)
    for (const rule of e.failedRules || []) {
      const signature = fingerprint(e, rule);
      if (!signature) continue;
      for (const op of ops) {
        const candidate = recipe(op, e, evidence);
        if (!candidate) continue;
        eligible++;
        const found = index
          .get(signature)
          ?.find((t) => t.rule === rule && same(t.recipe, candidate));
        if (found) {
          if (!matched.has(op) && origin && found.gated.sourceOrigin !== origin)
            crossOriginHits++;
          matched.add(op);
          signatures.add(signature);
        }
      }
    }
  // Count unique reused operations; denominator is unique safe candidate operations as well.
  const safeOps = ops.filter((op) =>
    scan.elements.some(
      (e) =>
        (e.failedRules || []).some((r) => fingerprint(e, r)) &&
        recipe(op, e, evidence),
    ),
  );
  return {
    algorithm: SIGNATURE_ALGORITHM,
    eligible: safeOps.length,
    hits: matched.size,
    crossOriginHits,
    matchedOps: [...matched],
    signatures: [...signatures],
    lookupMs: performance.now() - start,
    libraryDigest: hash(library),
  };
}
/** Instantiate learned operation shapes. Every value and selector comes from the new page. */
export function instantiateFingerprints(
  scan: ScanSnapshot,
  c: FixerConfig,
  library: FingerprintLibrary,
  origin?: string,
) {
  const started = performance.now(),
    ops: PatchOp[] = [],
    evidence: PatchEvidence[] = [],
    satisfied = new Set<string>(),
    signatures = new Set<string>();
  const index = new Map<string, Entry[]>();
  for (const entry of library.entries) {
    const list = index.get(entry.signature) || [];
    list.push(entry);
    index.set(entry.signature, list);
  }
  let eligible = 0,
    crossOriginHits = 0;
  for (const e of scan.elements)
    for (const rule of e.failedRules || []) {
      const signature = fingerprint(e, rule);
      if (!signature) continue;
      const enabled =
        rule === "color-contrast"
          ? c.rules.contrast
          : rule === "image-alt"
            ? c.rules.alt
            : c.rules.labels;
      if (!enabled) continue;
      eligible++;
      for (const entry of index.get(signature) || []) {
        const r = entry.recipe;
        if (r.kind === "css") {
          if (
            rule !== "color-contrast" ||
            !e.css ||
            !e.background ||
            !e.text ||
            !same(r.properties, ["color"]) ||
            satisfied.has(e.selector + "|color")
          )
            continue;
          const color = improveContrast(
            e.color,
            e.background || "",
            c.contrastRatio,
          );
          if (!color) continue;
          ops.push({
            op: "injectCSS",
            rules: [
              {
                selector: e.css,
                declarations: [
                  { property: "color", value: color, important: true },
                ],
              },
            ],
          });
          satisfied.add(e.selector + "|color");
        } else {
          if (
            !["aria-label", "alt"].includes(r.name) ||
            satisfied.has(e.selector + "|" + r.name)
          )
            continue;
          let value: string | undefined,
            review = false;
          if (
            r.name === "aria-label" &&
            ["label", "button-name", "link-name", "select-name"].includes(
              rule,
            ) &&
            !e.named
          ) {
            if (r.source === "author title") value = e.title;
            if (r.source === "placeholder") value = e.placeholder;
            if (r.source === "adjacent visible context") {
              value = e.context;
              review = true;
            }
            // Fresh resolver must select this exact observed string; no cached judgement wins over new context.
            if (
              !value ||
              contextualName(e) !== value.replace(/\s+/g, " ").trim()
            )
              continue;
            value = value.replace(/\s+/g, " ").trim();
          } else if (
            r.name === "alt" &&
            rule === "image-alt" &&
            e.image &&
            e.alt === null
          ) {
            const fresh = imageName(e, c);
            if (!fresh || fresh.source !== r.source) continue;
            value = fresh.value;
            review = fresh.review;
          } else continue;
          if (
            value === undefined ||
            (!value && !r.source.startsWith("decorative:"))
          )
            continue;
          ops.push({
            op: "setAttribute",
            selector: e.selector,
            name: r.name,
            value,
          });
          evidence.push({
            selector: e.selector,
            attribute: r.name,
            value,
            source: r.source,
            review,
          });
          satisfied.add(e.selector + "|" + r.name);
        }
        signatures.add(signature);
        if (origin && entry.gated.sourceOrigin !== origin) crossOriginHits++;
        break;
      }
    }
  const metrics: FingerprintMatches = {
    algorithm: SIGNATURE_ALGORITHM,
    eligible,
    hits: ops.length,
    crossOriginHits,
    matchedOps: ops,
    signatures: [...signatures],
    lookupMs: performance.now() - started,
    libraryDigest: hash(library),
  };
  return { ops, evidence, satisfied, metrics };
}
export function learnFingerprints(
  input: {
    url: string;
    spec: PatchSpec;
    before: Pick<ScanSnapshot, "elements">;
    after: Pick<ScanSnapshot, "elements">;
    evidence: PatchEvidence[];
    config: FixerConfig;
    gatePassed: boolean;
  },
  library: FingerprintLibrary,
): FingerprintLibrary {
  if (!input.gatePassed || !input.spec.ops.length) return library;
  const entries = new Map(
    library.entries.map((e) => [
      hash({ signature: e.signature, recipe: e.recipe }),
      e,
    ]),
  );
  for (const e of input.before.elements)
    for (const rule of e.failedRules || []) {
      const signature = fingerprint(e, rule);
      if (!signature) continue;
      const after = input.after.elements.find((a) => a.selector === e.selector);
      if (!after || (after.failedRules || []).includes(rule)) continue;
      for (const op of input.spec.ops) {
        const r = recipe(op, e, input.evidence);
        if (!r) continue;
        const entry: Entry = {
          signature,
          rule,
          recipe: r,
          gated: {
            sourceOrigin: new URL(input.url).origin,
            specDigest: hash(input.spec),
            configDigest: hash(input.config),
            at: new Date().toISOString(),
          },
        };
        const key = hash({ signature, recipe: r });
        if (!entries.has(key)) entries.set(key, entry);
      }
    }
  return { version: 1, entries: [...entries.values()].slice(-10000) };
}
export function writeLibrary(path: string, library: FingerprintLibrary) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = path + "." + process.pid + ".tmp";
  writeFileSync(temp, JSON.stringify(library, null, 2), { mode: 0o600 });
  renameSync(temp, path);
}
