import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LAWS,
  buildStatement,
  neutraliseClaims,
  renderStatementHtml,
  renderStatementMarkdown,
  statementBundle,
  FORBIDDEN_CLAIM_PATTERNS,
  type Law,
} from "../../fixer/statement.ts";
import { renderReport } from "../../fixer/report.ts";
import { main as statementCli } from "../../fixer/statement-cli.ts";
import type { SiteResult } from "../../fixer/types.ts";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../fixtures/statement/${name}.result.json`, import.meta.url),
      "utf8",
    ),
  ) as SiteResult;

const demo = fixture("demo-shop");
const w3c = fixture("w3c-bad-demo");
const govuk = fixture("gov-uk");
const REAL = { demo, w3c, govuk };

// The claims a statement must never make, in any spelling the regexes are meant to catch.
const FORBIDDEN_TEXT = [
  /fully\W*compliant/i,
  /fully\W*conformant/i,
  /100\s*%/,
  /100\s*percent/i,
  /certified/i,
];

function statementSection(report: string): string {
  const section = report.match(/<section id="accessibility-statement">[\s\S]*?<\/section>/);
  const data = report.match(/<script type="application\/json" id="statement-data">[\s\S]*?<\/script>/);
  if (!section || !data) throw new Error("statement section missing from owner report");
  return section[0] + data[0];
}

function assertNoForbiddenClaims(text: string) {
  for (const pattern of FORBIDDEN_TEXT) expect(text).not.toMatch(pattern);
}

describe("accessibility statement: real L1 results", () => {
  it("states partial progress with the real known-issue count (W3C demo: 46)", () => {
    const m = buildStatement(w3c, "eaa");
    expect(m.status.key).toBe("partially_meets");
    expect(m.status.label).toBe("Partially meets; 46 known issues");
    expect(m.knownIssues).toBe(46);
  });

  it("states partial progress for the gov.uk result (2 known issues)", () => {
    const m = buildStatement(govuk, "ada");
    expect(m.status.label).toBe("Partially meets; 2 known issues");
    expect(m.status.detail).toContain("prepared repairs are live");
  });

  it("reports no known automated issues for the demo shop, without claiming conformance", () => {
    const m = buildStatement(demo, "rpwd");
    expect(m.status.key).toBe("no_known_issues");
    expect(m.status.label).toBe("No known automated issues in this scan");
    const md = renderStatementMarkdown(m);
    expect(md).toContain("this is not a conformance determination");
    expect(md).toContain("Pages tested");
  });

  it("uses the recorded scan date and time in UTC, not the machine's time zone", () => {
    const m = buildStatement(demo, "eaa");
    expect(m.lastTestedText).toBe("28 November 2026, 18:43 UTC");
    expect(m.lastTestedIso).toBe("2026-11-28T18:43:10.957Z");
    expect(renderStatementHtml(m)).toContain(
      '<time datetime="2026-11-28T18:43:10.957Z">28 November 2026, 18:43 UTC</time>',
    );
  });

  it("lists the real remaining issues with their plain meaning and residual reasons", () => {
    const md = renderStatementMarkdown(buildStatement(w3c, "eaa"));
    expect(md).toContain("Images without text alternatives (image-alt): 23");
    expect(md).toContain("Content outside landmark regions (region): 22");
    expect(md).toContain("23 images still need a text description");
    expect(md).toContain("Lift could not describe this image reliably");
    expect(md).not.toContain("allowlisted");
    expect(md).toContain("Possible issue to review, not confirmed: Small touch targets (small-target): 47");
  });

  it("keeps the placeholders the owner must complete", () => {
    const m = buildStatement(govuk, "ada");
    const md = renderStatementMarkdown(m);
    const html = renderStatementHtml(m);
    expect(md).toContain("**[ORGANISATION NAME]**");
    expect(md).toContain("**[ACCESSIBILITY CONTACT EMAIL]**");
    expect(html).toContain('<mark class="ph">[ACCESSIBILITY CONTACT EMAIL]</mark>');
  });

  it("builds all three legal variants, each with a not-legal-advice note", () => {
    for (const law of LAWS) {
      const m = buildStatement(govuk, law);
      expect(m.sections.at(-1)?.heading).toMatch(/About the/);
      expect(renderStatementMarkdown(m)).toMatch(/not legal advice/i);
      expect(renderStatementHtml(m)).toMatch(/not legal advice/i);
    }
    expect(renderStatementMarkdown(buildStatement(govuk, "eaa"))).toContain("European Accessibility Act");
    expect(renderStatementMarkdown(buildStatement(govuk, "ada"))).toContain("Title III of the ADA");
    expect(renderStatementMarkdown(buildStatement(govuk, "rpwd"))).toContain("section 42");
  });

  it("is deterministic for the same input", () => {
    expect(statementBundle(w3c)).toEqual(statementBundle(w3c));
  });
});

describe("accessibility statement: status is driven by the data", () => {
  const withGate = (gate: unknown, base: SiteResult = w3c): SiteResult =>
    ({ ...base, gate }) as SiteResult;

  it("says not yet repaired when the safety gate blocked the repairs, and counts the original page", () => {
    const m = buildStatement(withGate({ passed: false, reasons: ["2 new axe node/rule violations"] }), "eaa");
    expect(m.status.key).toBe("not_yet_repaired");
    expect(m.status.label).toBe("Not yet repaired: 67 known issues");
    expect(m.status.detail).toContain("2 new axe node/rule violations");
  });

  it("states no status when the page was unstable", () => {
    const m = buildStatement(withGate({ passed: false, status: "unstable", reasons: [] }), "eaa");
    expect(m.status.key).toBe("not_determined");
    expect(m.status.label).toBe("Status not determined");
    expect(renderStatementMarkdown(m)).not.toMatch(/Partially meets/);
  });

  it("states no status without a recorded scan time", () => {
    const m = buildStatement({ ...w3c, scannedAt: undefined } as unknown as SiteResult, "eaa");
    expect(m.status.key).toBe("not_determined");
    expect(m.lastTestedText).toBe("Unknown: re-scan required");
    expect(renderStatementMarkdown(m)).toContain("Unknown: re-scan required");
  });

  it("reads older results that predate gate.status, using gate.passed", () => {
    const legacy = { ...w3c, gate: { passed: true, reasons: [] } } as SiteResult;
    expect(buildStatement(legacy, "eaa").status.key).toBe("partially_meets");
  });

  it("rejects input that is not an L1 result", () => {
    expect(() => buildStatement("nope", "eaa")).toThrow(/Not an L1 result/);
    expect(() => buildStatement({ url: "https://x.test/" }, "eaa")).toThrow(/missing before\/after/);
    expect(() => buildStatement(demo, "gdpr" as Law)).toThrow(/Unknown law/);
  });

  it("tolerates result files that lack optional fields", () => {
    const sparse = {
      url: "https://example.test/",
      finalUrl: "https://example.test/",
      scannedAt: "2026-11-28T10:00:00.000Z",
      before: { findings: [] },
      after: { findings: [] },
    };
    const m = buildStatement(sparse, "eaa");
    expect(m.status.key).toBe("not_determined");
    expect(renderStatementMarkdown(m)).toContain("Known limitations");
  });
});

describe("accessibility statement: never claims compliance, conformance or certification", () => {
  it("the neutraliser rewrites every forbidden spelling, and leaves honest negatives alone", () => {
    const hostile = [
      "fully compliant",
      "Fully Compliant",
      "f.u.l.l.y compliant",
      "fully *compliant*",
      "fully-conformant",
      "fully conforms",
      "fully accessible",
      "100%",
      "100 %",
      "100 percent",
      "one hundred percent",
      "certified",
      "CERTIFIED",
      "c-e-r-t-i-f-i-e-d",
      "WCAG compliant",
    ];
    for (const text of hostile) {
      const out = neutraliseClaims(`Our site is ${text}.`);
      expect(out).toContain("[claim removed]");
      assertNoForbiddenClaims(out);
    }
    expect(neutraliseClaims("This page is not fully accessible.")).toBe("This page is not fully accessible.");
    expect(neutraliseClaims("Partially meets; 3 known issues")).toBe("Partially meets; 3 known issues");
    expect(FORBIDDEN_CLAIM_PATTERNS.length).toBeGreaterThan(0);
  });

  it("never outputs a forbidden claim for any real result, law, or format", () => {
    for (const r of [demo, w3c, govuk])
      for (const law of LAWS) {
        const m = buildStatement(r, law);
        assertNoForbiddenClaims(renderStatementMarkdown(m));
        assertNoForbiddenClaims(renderStatementHtml(m));
      }
  });

  it("never outputs a forbidden claim when page text and scan fields are hostile", () => {
    const hostile = "Fully compliant, certified, 100% accessible. f.u.l.l.y *compliant*";
    const adversarial: SiteResult = {
      ...w3c,
      url: `https://evil.test/${encodeURIComponent(hostile)}`,
      finalUrl: `https://evil.test/100%/fully compliant/certified`,
      configDigest: hostile,
      pending: [hostile],
      rejected: [hostile],
      residuals: [{ rule: hostile, reason: hostile, count: 3 }],
      gate: { passed: true, status: "passed", reasons: [hostile] },
      before: {
        ...w3c.before,
        findings: [
          { rule: hostile, selector: "#x", help: hostile, source: "axe", groups: ["blind_sr"] },
        ],
      },
      after: {
        ...w3c.after,
        findings: [
          { rule: "image-alt", selector: "#y", help: hostile, source: "axe", groups: ["blind_sr"] },
          { rule: hostile, selector: "#z", help: hostile, source: "heuristic", groups: ["cognitive"] },
        ],
      },
    };
    for (const law of LAWS) {
      const m = buildStatement(adversarial, law);
      const md = renderStatementMarkdown(m);
      const html = renderStatementHtml(m);
      assertNoForbiddenClaims(md);
      assertNoForbiddenClaims(html);
      assertNoForbiddenClaims(m.status.label + m.status.detail);
      expect(md).toContain("[claim removed]");
    }
    // The rest of the owner report is pre-existing layout and scan text (its CSS has
    // width percentages), so the claim guarantee is asserted on the statement section.
    assertNoForbiddenClaims(statementSection(renderReport(adversarial)));
  });

  it("never outputs a forbidden claim when the result has no findings at all", () => {
    const empty: SiteResult = {
      ...demo,
      before: { ...demo.before, findings: [] },
      after: { ...demo.after, findings: [] },
      gate: { passed: true, status: "passed", reasons: [] },
    };
    for (const law of LAWS) assertNoForbiddenClaims(renderStatementHtml(buildStatement(empty, law)));
  });
});

describe("accessibility statement: escaping", () => {
  it("escapes page-derived markup in HTML and Markdown", () => {
    const hostile = {
      ...demo,
      finalUrl: "https://example.test/?x=<script>alert(1)</script>*_[link](javascript:x)",
    } as SiteResult;
    const html = renderStatementHtml(buildStatement(hostile, "eaa"));
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    const md = renderStatementMarkdown(buildStatement(hostile, "eaa"));
    expect(md).toContain("\\*\\_\\[link\\]");
  });

  it("keeps the HTML document valid in shape: language, charset, one main landmark, skip link", () => {
    const html = renderStatementHtml(buildStatement(govuk, "eaa"));
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html.match(/<main\b/g)?.length).toBe(1);
    expect(html).toContain('href="#main"');
  });
});

describe("accessibility statement: owner report download", () => {
  it("adds a download button and embeds all six drafts as inert data", () => {
    const report = renderReport(w3c);
    expect(report).toContain("Download your accessibility statement");
    expect(report).toContain('id="statement-data"');
    expect(report).toContain('<select id="statement-law">');
    const json = report.match(/<script type="application\/json" id="statement-data">([\s\S]*?)<\/script>/);
    expect(json).not.toBeNull();
    const bundle = JSON.parse(json![1]!);
    for (const law of LAWS) {
      expect(bundle[law].html).toContain("Partially meets; 46 known issues");
      expect(bundle[law].md).toContain("Partially meets; 46 known issues");
    }
    assertNoForbiddenClaims(statementSection(report));
  });

  it("keeps the existing owner-report honesty lines", () => {
    const report = renderReport(demo);
    expect(report).toContain("simulation of assistive technology");
    expect(report).toContain("not a compliance percentage");
  });

  it("cannot break out of the embedded JSON", () => {
    const report = renderReport({
      ...w3c,
      finalUrl: "https://example.test/</script><script>alert(1)</script>",
    });
    expect(report.match(/<\/script>/g)?.length).toBeGreaterThan(0);
    expect(report).not.toContain("<script>alert(1)</script>");
  });
});

describe("accessibility statement CLI", () => {
  it("writes Markdown and HTML for every variant", () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-statement-"));
    try {
      const input = join(dir, "result.json");
      const out = join(dir, "out");
      writeFileSync(input, JSON.stringify(govuk));
      const logs: string[] = [];
      const log = console.log;
      console.log = (line: string) => logs.push(line);
      try {
        statementCli(["--result", input, "--out", out]);
      } finally {
        console.log = log;
      }
      const summary = JSON.parse(logs[0]!);
      expect(summary.status).toBe("partially_meets");
      expect(summary.knownIssues).toBe(2);
      expect(summary.files).toHaveLength(6);
      for (const law of LAWS) {
        expect(existsSync(join(out, `accessibility-statement-${law}.md`))).toBe(true);
        const html = readFileSync(join(out, `accessibility-statement-${law}.html`), "utf8");
        assertNoForbiddenClaims(html);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("accepts one law, and rejects missing or unknown arguments", () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-statement-"));
    try {
      const input = join(dir, "result.json");
      writeFileSync(input, JSON.stringify(demo));
      const log = console.log;
      console.log = () => {};
      try {
        statementCli(["--result", input, "--law", "ada", "--out", join(dir, "one")]);
      } finally {
        console.log = log;
      }
      expect(existsSync(join(dir, "one", "accessibility-statement-ada.html"))).toBe(true);
      expect(existsSync(join(dir, "one", "accessibility-statement-eaa.html"))).toBe(false);
      expect(() => statementCli([])).toThrow(/Usage: npm run statement/);
      expect(() => statementCli(["--result", input, "--law", "gdpr"])).toThrow(/--law must be one of/);
      expect(() => statementCli(["--result", join(dir, "missing.json")])).toThrow(/Could not read/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

