// Accessibility statement generator (P6). Pure: no browser, no network.
// Input is an L1 SiteResult (fixer result.json). Output is an owner-editable draft
// in Markdown and HTML. The text is driven by the scan data and NEVER claims
// compliance, conformance or certification. Every output passes through
// neutraliseClaims(), so even hostile page text cannot put a forbidden claim
// into a statement.
import type { Finding, SiteResult } from "./types.ts";

export const LAWS = ["eaa", "ada", "rpwd"] as const;
export type Law = (typeof LAWS)[number];

export const LAW_LABELS: Record<Law, string> = {
  eaa: "EU European Accessibility Act (EAA)",
  ada: "US Americans with Disabilities Act (ADA)",
  rpwd: "India Rights of Persons with Disabilities Act, 2016 (RPwD)",
};

const LAW_INFO: Record<Law, { heading: string; paragraphs: string[] }> = {
  eaa: {
    heading: "About the European Accessibility Act",
    paragraphs: [
      "Directive (EU) 2019/882, the European Accessibility Act, has applied since 28 June 2025 to certain products and services, including some e-commerce and banking services, subject to exemptions and national transition rules. The harmonised standard EN 301 549 builds on WCAG 2.1 Level AA.",
      "This draft follows the information commonly published for EU digital services: a commitment, known limitations, a feedback route and the assessment date. Whether your service is covered, and what you must publish, depends on your activity and country.",
    ],
  },
  ada: {
    heading: "About the Americans with Disabilities Act",
    paragraphs: [
      "Title III of the ADA covers places of public accommodation. US courts have often used WCAG 2.x Level AA as the benchmark when judging website access. The Department of Justice's 2024 rule under Title II sets WCAG 2.1 Level AA for state and local government web content, with phased compliance dates.",
      "Whether this website is covered, and what a court or agency would expect, depends on the facts. This draft follows the information commonly published for US websites: scope, known issues, a contact route and the assessment date.",
    ],
  },
  rpwd: {
    heading: "About the Rights of Persons with Disabilities Act, 2016",
    paragraphs: [
      "The RPwD Act 2016 addresses accessibility of information and communication technology (section 42) and of services (section 46). Indian government sites are often guided by the Guidelines for Indian Government Websites and Apps (GIGW), which reference WCAG-based accessibility.",
      "This draft follows the information commonly published for Indian websites: commitment, known limitations, a grievance or feedback route and the assessment date. Check with a qualified adviser which obligations apply to your organisation.",
    ],
  },
};

// ---------------------------------------------------------------------------
// Claim neutraliser. Forbidden claims are matched even when split by punctuation,
// spaces or markdown emphasis (e.g. "fully *compliant*", "f-u-l-l-y compliant").
// ---------------------------------------------------------------------------
const SEP = "[\\W_]*";
const letters = (word: string) =>
  word.replace(/\s/g, "").split("").join(SEP);

export const FORBIDDEN_CLAIM_PATTERNS: RegExp[] = [
  new RegExp(
    `(?<!\\bnot\\W{1,3})\\b${letters("fully")}${SEP}(?:${letters("compliant")}|${letters("conformant")}|${letters("conforming")}|${letters("conforms")}|${letters("accessible")}|${letters("meets")})`,
    "gi",
  ),
  new RegExp(`${letters("compliant")}`, "gi"),
  new RegExp(`${letters("conformant")}`, "gi"),
  new RegExp(`${letters("certified")}`, "gi"),
  new RegExp(`100${SEP}%`, "gi"),
  new RegExp(`100${SEP}${letters("percent")}`, "gi"),
  new RegExp(`${letters("one hundred percent")}`, "gi"),
];

export const CLAIM_REMOVED = "[claim removed]";

/** Replaces any forbidden claim wording with a neutral marker. Applied to all output. */
export function neutraliseClaims(text: string): string {
  let out = text;
  for (const pattern of FORBIDDEN_CLAIM_PATTERNS)
    out = out.replace(pattern, CLAIM_REMOVED);
  return out;
}

// ---------------------------------------------------------------------------
// Input normalisation (defensive: result files may be from older schemas).
// ---------------------------------------------------------------------------
const asArray = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const asText = (x: unknown): string => (typeof x === "string" ? x : "");
const asCount = (x: unknown): number =>
  typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0;

function findingsOf(snapshot: unknown): Finding[] {
  const list = (snapshot as { findings?: unknown } | undefined)?.findings;
  return asArray(list).filter(
    (f): f is Finding =>
      typeof f === "object" && f !== null && typeof (f as Finding).rule === "string",
  );
}

function taskStatus(snapshot: unknown, key: "keyboard" | "screen_reader"): string {
  const task = (snapshot as { tasks?: Record<string, { status?: unknown }> } | undefined)
    ?.tasks?.[key];
  switch (asText(task?.status)) {
    case "passed":
      return "passed";
    case "failed":
      return "failed";
    case "not_applicable":
      return "not applicable";
    default:
      return "not recorded";
  }
}

function parseIso(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December",
];

/** e.g. "29 November 2026, 15:03 UTC" (UTC, so output does not depend on the machine's time zone). */
export function formatUtc(d: Date): string {
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

// Plain-language names for the rules that dominate real results (WebAIM Million-style
// categories). Unknown rules fall back to "Automated rule <id>", so the statement is
// never silent about a rule it does not recognise.
const PLAIN_RULE: Record<string, string> = {
  "image-alt": "Images without text alternatives",
  "input-image-alt": "Image buttons without text alternatives",
  label: "Form fields without labels",
  "select-name": "Dropdown menus without labels",
  "link-name": "Links without descriptive text",
  "button-name": "Buttons without accessible names",
  "color-contrast": "Text with too little colour contrast",
  "html-has-lang": "Page language not declared",
  "html-lang-valid": "Page language code not valid",
  "document-title": "Page without a usable title",
  region: "Content outside landmark regions",
  "landmark-one-main": "No single main landmark",
  "page-has-heading-one": "No level-1 heading",
  "heading-order": "Headings out of order",
  list: "Lists built incorrectly",
  listitem: "List items outside lists",
  "definition-list": "Definition lists built incorrectly",
  dlitem: "Definition items outside lists",
  "duplicate-id": "Duplicate element IDs",
  "frame-title": "Frames without titles",
  "meta-viewport": "Zoom disabled on mobile",
  bypass: "No way to skip repeated content",
  "small-target": "Small touch targets",
  "keyboard-unreachable": "Controls possibly unreachable by keyboard",
  "keyboard-trap-risk": "Possible keyboard trap",
  autoplay: "Autoplaying media",
  "fast-animation": "Fast animation",
};

// Scanner residual reasons are written for developers. Owners get the plain meaning.
const PLAIN_REASON: [RegExp, string][] = [
  [/^Rule requires a human\/source repair/, "Needs a change to the page's source or content, which Lift does not make automatically."],
  [/^UNFIXED:/, "Lift could not describe this image reliably, so a person needs to write its text."],
  [/^Image did not load/, "The image did not load during the scan, so it could not be described."],
  [/^Needs a description|needs description/i, "A person needs to write a description for this image."],
  [/guard rejected/, "A safety check rejected the automatic repair for this element."],
  [/Transparent\/image background/, "The text sits on an image or transparent background, so its contrast cannot be fixed safely."],
  [/operation budget reached/, "The automatic repair limit was reached. This item was lower priority."],
  [/Cross-frame|shadow target/, "The element is inside a frame or component that Lift cannot reach from the main page."],
  [/discovery budget/, "The scan's discovery limit did not reach this element."],
  [/did not resolve this rule/, "An automatic repair was prepared but did not clear this issue. A person needs to review it."],
  [/Model service unavailable/, "The AI description service was unavailable, so a person needs to write the text."],
  [/quota exhausted/, "The AI description quota was used up, so a person needs to write the text."],
  [/No sufficiently meaningful context/, "No reliable description or safe automatic fix was found."],
];
const plainReason = (reason: string) => {
  for (const [pattern, plain] of PLAIN_REASON) if (pattern.test(reason)) return plain;
  return reason.replace(/\.?$/, ".");
};

const plainRule = (rule: string) =>
  PLAIN_RULE[rule] ?? `Automated rule "${rule}"`;

function countByRule(findings: Finding[]): { rule: string; count: number }[] {
  const map = new Map<string, number>();
  for (const f of findings) map.set(f.rule, (map.get(f.rule) ?? 0) + 1);
  return [...map.entries()]
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule));
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------
export type StatusKey =
  | "not_determined"
  | "not_yet_repaired"
  | "partially_meets"
  | "no_known_issues";

export type Block =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "note"; text: string };

export interface StatementSection {
  id: string;
  heading: string;
  blocks: Block[];
}

export interface StatementModel {
  law: Law;
  lawLabel: string;
  host: string;
  siteUrl: string;
  lastTestedIso: string | null;
  lastTestedText: string;
  status: { key: StatusKey; label: string; detail: string };
  knownIssues: number;
  sections: StatementSection[];
}

// Text may contain {{placeholder}} markers. They render as [PLACEHOLDER] in Markdown
// and as highlighted [PLACEHOLDER] in HTML, so the owner can find what to complete.
const PH = (name: string) => `{{${name}}}`;

export function buildStatement(input: unknown, law: Law): StatementModel {
  if (!LAWS.includes(law)) throw new Error(`Unknown law variant: ${law}`);
  if (typeof input !== "object" || input === null)
    throw new Error("Not an L1 result: expected a JSON object");
  const r = input as Partial<SiteResult> & Record<string, unknown>;
  const before = findingsOf(r.before);
  const after = findingsOf(r.after);
  if (!("before" in r) || !("after" in r))
    throw new Error("Not an L1 result: missing before/after snapshots");

  const rawUrl = asText(r.finalUrl) || asText(r.url);
  const siteUrl = neutraliseClaims(rawUrl || "(URL not recorded)");
  let host = "this website";
  try {
    if (rawUrl) host = neutraliseClaims(new URL(rawUrl).host);
  } catch {
    host = "this website";
  }

  const scanned = parseIso(r.scannedAt);
  const gateRaw = (r.gate ?? {}) as { passed?: unknown; status?: unknown; reasons?: unknown };
  const reasons = asArray(gateRaw.reasons).map(asText).filter(Boolean).map(neutraliseClaims);
  let gate: "passed" | "blocked" | "unstable" | "unknown";
  if (gateRaw.status === "unstable") gate = "unstable";
  else if (typeof gateRaw.passed === "boolean")
    gate = gateRaw.passed ? "passed" : "blocked";
  else if (gateRaw.status === "passed") gate = "passed";
  else if (gateRaw.status === "blocked") gate = "blocked";
  else gate = "unknown";

  const axeBefore = before.filter((f) => f.source === "axe");
  const axeAfter = after.filter((f) => f.source === "axe");
  const heuristicAfter = after.filter((f) => f.source !== "axe");
  const spec = r.spec as { ops?: unknown[] } | undefined;
  const preparedRepairs = asArray(spec?.ops).length || asCount(r.candidatePatchCount);
  const rejected = asArray(r.rejected).length;
  const altQuality = r.altQuality;
  const generatedAlt = Object.entries(altQuality?.bySource ?? {})
    .filter(([source]) =>
      ["model", "model (local)", "caption", "context", "filename", "ocr"].includes(source),
    )
    .reduce((n, [, group]) => n + asCount(group?.count), 0);
  const needsDescription = asCount(altQuality?.needsDescription);
  const residuals = asArray(r.residuals) as { rule?: unknown; reason?: unknown; count?: unknown }[];

  // Which findings describe the page the owner would be serving?
  // A blocked gate means no repairs are released, so the original findings apply.
  const live = gate === "passed" ? axeAfter : axeBefore;
  const knownIssues = live.length;
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  let key: StatusKey;
  let label: string;
  let detail: string;
  if (!scanned || gate === "unstable" || gate === "unknown") {
    key = "not_determined";
    label = "Status not determined";
    detail =
      !scanned
        ? "The scan has no recorded date and time, so no status is stated. Re-scan the page before publishing."
        : gate === "unstable"
          ? "The last scan did not produce a stable result, so no status is stated. Re-scan the page before publishing."
          : "The scan did not record its safety-gate outcome, so no status is stated. Re-scan the page before publishing.";
  } else if (gate === "blocked") {
    key = "not_yet_repaired";
    label = `Not yet repaired: ${knownIssues} known ${plural(knownIssues, "issue", "issues")}`;
    detail =
      "The safety gate blocked this scan's repairs, so none are released" +
      (reasons.length ? ` (${reasons.join("; ")})` : "") +
      ". The page is in its original state, and the issues listed below apply to it.";
  } else if (knownIssues > 0) {
    key = "partially_meets";
    label = `Partially meets; ${knownIssues} known ${plural(knownIssues, "issue", "issues")}`;
    detail =
      "Automated checks still find these issues after the repairs prepared by this scan. They are listed under Known limitations. Partial progress is not a conformance claim. These counts assume the prepared repairs are live: confirm that before publishing.";
  } else {
    key = "no_known_issues";
    label = "No known automated issues in this scan";
    detail =
      "Automated checks found no remaining issues on this page. Automated checks cover only part of the standard, so this is not a conformance determination. Testing with assistive technology and disabled people has not been completed." +
      (preparedRepairs > 0 ? " These counts assume the prepared repairs are live: confirm that before publishing." : "");
  }

  const sections: StatementSection[] = [];
  const scannedText = scanned ? formatUtc(scanned) : "Unknown: re-scan required";

  // 1. Commitment
  sections.push({
    id: "commitment",
    heading: "Our commitment",
    blocks: [
      {
        kind: "p",
        text: `${PH("ORGANISATION NAME")} wants this website to be usable by as many people as possible, including people with disabilities. Our target is WCAG 2.1 Level AA. ${PH("OWNER: confirm or change this target")}`,
      },
      {
        kind: "p",
        text: `This statement covers ${siteUrl} only. Other pages of the site are not described here unless they are listed in ${PH("OTHER PAGES COVERED, IF ANY")}.`,
      },
    ],
  });

  // 2. Measures
  const measures: string[] = [
    `Automated accessibility rules (axe-core) were run on the page before and after repairs. Findings: ${axeBefore.length} before, ${axeAfter.length} after.`,
    gate === "passed"
      ? preparedRepairs > 0
        ? `${preparedRepairs} ${plural(preparedRepairs, "repair was", "repairs were")} prepared and passed the safety gate. Each ran in a real browser and was rejected if it added a new automated finding or changed the page beyond the set limit. Repairs reach visitors only after owner approval.`
        : "No automatic repairs were prepared for this page."
      : gate === "blocked"
        ? `${preparedRepairs} ${plural(preparedRepairs, "repair was", "repairs were")} prepared, but the safety gate blocked them, so none were released.`
        : "No repair outcome is recorded for this scan.",
    `Repair candidates rejected by safety checks: ${rejected}.`,
    `Keyboard-only simulation: ${taskStatus(r.before, "keyboard")} before, ${taskStatus(r.after, "keyboard")} after. Accessibility-tree simulation: ${taskStatus(r.before, "screen_reader")} before, ${taskStatus(r.after, "screen_reader")} after. These simulate assistive technology. They are not tests with disabled people.`,
    "Heuristic checks looked for small touch targets, possible keyboard traps, hover-only menus, autoplaying media and fast animation. Those results are suggestions that need human review.",
  ];
  if (generatedAlt > 0)
    measures.push(
      `${generatedAlt} alternative ${plural(generatedAlt, "text was", "texts were")} generated automatically from images, captions, filenames or context. ${plural(generatedAlt, "It can be", "They can be")} wrong and needs review.`,
    );
  sections.push({
    id: "measures",
    heading: "Measures taken",
    blocks: [{ kind: "ul", items: measures }],
  });

  // 3. Conformance status
  const statusBlocks: Block[] = [
    { kind: "note", text: `${label}.` },
    { kind: "p", text: detail },
    {
      kind: "p",
      text: "No conformance claim is made for this page. Lift does not certify accessibility, and this draft does not state whether the site meets any legal requirement.",
    },
  ];
  sections.push({
    id: "conformance",
    heading: "Conformance status",
    blocks: statusBlocks,
  });

  // 4. Known limitations
  const issueRows = countByRule(live);
  const residualByRule = new Map<string, string[]>();
  for (const x of residuals) {
    const rule = asText(x.rule);
    const reason = asText(x.reason);
    if (!rule || !reason) continue;
    const list = residualByRule.get(rule) ?? [];
    const plain = neutraliseClaims(plainReason(reason));
    if (!list.includes(plain)) list.push(plain);
    residualByRule.set(rule, list);
  }
  const limitations: Block[] = [];
  if (issueRows.length) {
    limitations.push({
      kind: "p",
      text:
        gate === "passed"
          ? "Known issues on the page after the repairs prepared by this scan:"
          : gate === "blocked"
            ? "Known issues on the original page (the safety gate blocked this scan's repairs):"
            : "Known issues recorded by this scan:",
    });
    limitations.push({
      kind: "ul",
      items: issueRows.map(({ rule, count }) => {
        const why = residualByRule.get(rule);
        return `${plainRule(rule)} (${rule}): ${count}${why ? `. Why it remains: ${why.join(" ")}` : ""}`;
      }),
    });
  } else {
    limitations.push({
      kind: "p",
      text: "No automated issues were recorded on this page in this scan.",
    });
  }
  if (needsDescription > 0)
    limitations.push({
      kind: "p",
      text: `${needsDescription} ${plural(needsDescription, "image still needs", "images still need")} a text description. Automation did not write one that could be verified.`,
    });
  const heuristicRows = countByRule(heuristicAfter);
  if (heuristicRows.length)
    limitations.push({
      kind: "ul",
      items: heuristicRows.map(
        ({ rule, count }) => `Possible issue to review, not confirmed: ${plainRule(rule)} (${rule}): ${count}`,
      ),
    });
  limitations.push({
    kind: "p",
    text: `Not covered by this statement: other pages; logged-in areas and checkout steps; PDFs and documents; video captions and audio; content added after the scan; testing with real screen readers, voice control or switch devices; and testing with disabled people. Repairs may not reach every element an automated rule can see.`,
  });
  sections.push({
    id: "limitations",
    heading: "Known limitations",
    blocks: limitations,
  });

  // 5. Feedback
  sections.push({
    id: "feedback",
    heading: "Feedback and contact",
    blocks: [
      {
        kind: "p",
        text: `If you find a barrier on this website, please tell us at ${PH("ACCESSIBILITY CONTACT EMAIL")} or through ${PH("FEEDBACK FORM LINK")}.`,
      },
      {
        kind: "ul",
        items: [
          "The page address and what you were trying to do.",
          "Your browser, device, and any assistive technology you use.",
        ],
      },
      {
        kind: "p",
        text: `We aim to reply within ${PH("NUMBER")} working days. ${PH("OPTIONAL: name of grievance or accessibility officer, if you have one")}`,
      },
    ],
  });

  // 6. Technical approach
  sections.push({
    id: "technical",
    heading: "Technical approach",
    blocks: [
      {
        kind: "ul",
        items: [
          "Repairs are a fixed set of safe changes, such as text alternatives, labels, page language, focus styles and keyboard behaviour. They are not arbitrary scripts.",
          "Changes can be delivered at the edge, in front of the site, or exported as reviewable source changes for your own code.",
          "Repairs stay off for visitors until the owner approves them. Undo returns the page to its original state.",
          "If a repair cannot run, or the delivery layer fails, the original page is served.",
          `Main technologies used by this site: ${PH("OWNER: e.g. WordPress, Shopify, custom HTML")}.`,
        ],
      },
    ],
  });

  // 7. Assessment method and date
  sections.push({
    id: "assessment",
    heading: "How this was assessed, and when",
    blocks: [
      {
        kind: "p",
        text: `The assessment combined automated rule checks, heuristic checks and keyboard and accessibility-tree simulations, on one page: ${siteUrl}.`,
      },
      {
        kind: "table",
        headers: ["Item", "Value"],
        rows: [
          ["Date and time of last test", scannedText],
          ["Pages tested", "1"],
          ["Scan configuration ID", asText(r.configDigest).slice(0, 12) || "not recorded"],
          ["Safety gate", gate === "passed" ? "passed" : gate === "blocked" ? "blocked" : gate],
          ["Testing with disabled people", "None recorded"],
        ],
      },
      {
        kind: "p",
        text: `Test again after significant changes to the page. This statement was last updated on ${PH("DATE")}. Next review: ${PH("DATE")}.`,
      },
    ],
  });

  // 8. Legal variant (informational only)
  sections.push({
    id: "law",
    heading: LAW_INFO[law].heading,
    blocks: [
      ...LAW_INFO[law].paragraphs.map((text) => ({ kind: "p" as const, text })),
      {
        kind: "note",
        text: "Informational draft, not legal advice. Check with a qualified adviser which obligations apply.",
      },
    ],
  });

  return {
    law,
    lawLabel: LAW_LABELS[law],
    host,
    siteUrl,
    lastTestedIso: scanned ? scanned.toISOString() : null,
    lastTestedText: scannedText,
    status: { key, label: neutraliseClaims(label), detail: neutraliseClaims(detail) },
    knownIssues,
    sections,
  };
}

// ---------------------------------------------------------------------------
// Renderers
// ---------------------------------------------------------------------------
const DRAFT_NOTICE =
  "Draft generated by Lift from automated scan data. The owner must review it, complete every highlighted placeholder, and check it before publishing. Not legal advice.";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const escapeMd = (s: string) => s.replace(/([\\`*_\[\]<>|])/g, "\\$1");

function splitPlaceholders(text: string): { ph: boolean; text: string }[] {
  return text
    .split(/(\{\{[^}]*\}\})/)
    .filter((s) => s.length > 0)
    .map((s) =>
      s.startsWith("{{") && s.endsWith("}}")
        ? { ph: true, text: s.slice(2, -2) }
        : { ph: false, text: s },
    );
}

const mdInline = (text: string) =>
  splitPlaceholders(text)
    .map((seg) => (seg.ph ? `**[${escapeMd(seg.text)}]**` : escapeMd(seg.text)))
    .join("");

const htmlInline = (text: string) =>
  splitPlaceholders(text)
    .map((seg) =>
      seg.ph
        ? `<mark class="ph">[${escapeHtml(seg.text)}]</mark>`
        : escapeHtml(seg.text),
    )
    .join("");

export function renderStatementMarkdown(m: StatementModel): string {
  const lines: string[] = [];
  lines.push(`# Accessibility statement: ${escapeMd(m.host)}`, "");
  lines.push(`> ${DRAFT_NOTICE}`, "");
  lines.push(`**Website:** ${escapeMd(m.siteUrl)}  `);
  lines.push(`**Last tested:** ${escapeMd(m.lastTestedText)}  `);
  lines.push(`**Variant:** ${escapeMd(m.lawLabel)}`, "");
  for (const s of m.sections) {
    lines.push(`## ${escapeMd(s.heading)}`, "");
    for (const b of s.blocks) {
      if (b.kind === "p") lines.push(mdInline(b.text), "");
      else if (b.kind === "note") lines.push(`**${mdInline(b.text)}**`, "");
      else if (b.kind === "ul") {
        for (const item of b.items) lines.push(`- ${mdInline(item)}`);
        lines.push("");
      } else {
        lines.push(`| ${b.headers.map(escapeMd).join(" | ")} |`);
        lines.push(`| ${b.headers.map(() => "---").join(" | ")} |`);
        for (const row of b.rows)
          lines.push(`| ${row.map((c) => mdInline(c)).join(" | ")} |`);
        lines.push("");
      }
    }
  }
  return neutraliseClaims(lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n");
}

const HTML_CSS = `:root{font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;--ink:#172638;--paper:#f5f8f7;--surface:#fff;--accent:#244c62;--muted:#435965;--line:#cbd9d4;--ph:#fff1a8;color:var(--ink);background:var(--paper)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--ink:#eef5f3;--paper:#111e25;--surface:#192c35;--accent:#b3dcf2;--muted:#bbcfc8;--line:#34505a;--ph:#5b4d12}}
:root[data-theme="dark"]{--ink:#eef5f3;--paper:#111e25;--surface:#192c35;--accent:#b3dcf2;--muted:#bbcfc8;--line:#34505a;--ph:#5b4d12}
body{margin:0;background:var(--paper);color:var(--ink)}
main{max-width:820px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:clamp(26px,4.5vw,40px);line-height:1.15;margin:.4em 0}
h2{margin:0 0 .5em;font-size:22px;color:var(--accent)}
section{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:20px;margin:16px 0}
.draft{background:var(--ph);border-radius:10px;padding:12px 14px;font-size:15px}
.meta{color:var(--muted)}
.status{font-size:18px;font-weight:600}
.note{border-left:4px solid var(--accent);padding:8px 12px;background:var(--paper);border-radius:6px}
mark.ph{background:var(--ph);color:inherit;padding:0 .2em;border-radius:4px}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th,td{text-align:left;padding:8px;border-bottom:1px solid var(--line);overflow-wrap:anywhere;vertical-align:top}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:var(--surface);padding:8px}
a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
@media (max-width:600px){main{padding:12px 12px 36px}section{padding:14px}}
@media print{body{background:#fff;color:#000}section{border:1px solid #999}}`;

export function renderStatementHtml(m: StatementModel): string {
  const body: string[] = [];
  for (const s of m.sections) {
    const parts: string[] = [];
    for (const b of s.blocks) {
      if (b.kind === "p") parts.push(`<p>${htmlInline(b.text)}</p>`);
      else if (b.kind === "note")
        parts.push(`<p class="${s.id === "conformance" && b === s.blocks[0] ? "status" : "note"}">${htmlInline(b.text)}</p>`);
      else if (b.kind === "ul")
        parts.push(`<ul>${b.items.map((i) => `<li>${htmlInline(i)}</li>`).join("")}</ul>`);
      else
        parts.push(
          `<table><thead><tr>${b.headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${b.rows
            .map((row) => `<tr>${row.map((c) => `<td>${htmlInline(c)}</td>`).join("")}</tr>`)
            .join("")}</tbody></table>`,
        );
    }
    body.push(`<section id="${escapeHtml(s.id)}" aria-labelledby="h-${escapeHtml(s.id)}"><h2 id="h-${escapeHtml(s.id)}">${escapeHtml(s.heading)}</h2>${parts.join("")}</section>`);
  }
  const lastTested = m.lastTestedIso
    ? `<time datetime="${escapeHtml(m.lastTestedIso)}">${escapeHtml(m.lastTestedText)}</time>`
    : escapeHtml(m.lastTestedText);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Accessibility statement: ${escapeHtml(m.host)}</title>
<style>${HTML_CSS}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<main id="main">
<p class="draft"><strong>Draft.</strong> ${escapeHtml(DRAFT_NOTICE)}</p>
<h1>Accessibility statement: ${escapeHtml(m.host)}</h1>
<p class="meta">Website: ${escapeHtml(m.siteUrl)}<br>Last tested: ${lastTested}<br>Variant: ${escapeHtml(m.lawLabel)}</p>
${body.join("\n")}
</main>
</body>
</html>
`;
  return neutraliseClaims(html);
}

/** Both formats for every law variant, for the owner report download buttons. */
export function statementBundle(input: unknown): Record<Law, { html: string; md: string }> {
  const out = {} as Record<Law, { html: string; md: string }>;
  for (const law of LAWS) {
    const model = buildStatement(input, law);
    out[law] = { html: renderStatementHtml(model), md: renderStatementMarkdown(model) };
  }
  return out;
}
