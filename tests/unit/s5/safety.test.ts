import { describe, expect, it } from "vitest";
import { preferences, sessionTraits } from "../../../passport/preferences.ts";
import {
  validateTasks,
  scoreTasks,
  runTask,
} from "../../../agent-readiness/tasks.ts";
import { regressions } from "../../../guard/compare.ts";
import { approvedBaseline } from "../../../guard/watch.ts";
import { digest } from "../../../fixer/writer.ts";
import type { ScanSnapshot, SiteResult } from "../../../fixer/types.ts";
import type { Approval } from "../../../fixer/server.ts";
describe("S5 safety boundaries", () => {
  it("keeps sharing off by default; allowlists needs without contents or identity", () => {
    const p = preferences({
      largerText: true,
      email: "private",
      contrast: "invalid",
      shareSessionTraits: "true",
    });
    expect(p.largerText).toBe(true);
    expect(p.contrast).toBe("original");
    expect(p.shareSessionTraits).toBe(false);
    const traits = sessionTraits(p, ["en-US"]);
    expect(traits).toHaveLength(8);
    expect(traits).toContainEqual({ trait_key: "lift_lang", trait_value: "en", transient: true });
    expect(traits.every((t) => t.transient)).toBe(true);
    expect(JSON.stringify(traits)).not.toMatch(
      /private|email|identifier|shareSessionTraits/,
    );
  });
  it("refuses public mutations, javascript links declared as buttons, and nonloopback demo authority", () => {
    const task = {
      name: "Read",
      url: "https://example.org",
      steps: [{ by: "role", role: "button", name: "Buy", action: "click" }],
    };
    expect(() => validateTasks([task])).toThrow(/Public/);
    expect(() => validateTasks([{ ...task, localDemo: true }])).toThrow(
      /loopback/,
    );
    expect(() =>
      validateTasks([
        { ...task, steps: [{ by: "css", name: "#buy", action: "visible" }] },
      ]),
    ).toThrow();
  });
  it("never replaces an unavailable accessible target with a selector or coordinate", async () => {
    const calls: string[] = [];
    const page = {
      url: () => "https://example.org/",
      getByRole: () => {
        calls.push("role");
        return { waitFor: () => Promise.reject(new Error("missing")) };
      },
    };
    const r = await runTask(page as any, {
      name: "Read",
      url: "https://example.org/",
      steps: [{ by: "role", role: "link", name: "Contact", action: "click" }],
    });
    expect(r.success).toBe(false);
    expect(r.stepsCompleted).toBe(0);
    expect(calls).toEqual(["role"]);
  });
  it("scores actual success only, including failure after repairs", () => {
    const fail = { success: false, stepsCompleted: 3, evidence: [] },
      pass = { ...fail, success: true };
    const score = scoreTasks([
      {
        name: "a",
        url: "https://example.org",
        repair: "rules",
        before: fail,
        after: pass,
      },
      {
        name: "b",
        url: "https://example.org",
        repair: "rules",
        before: pass,
        after: fail,
      },
    ]);
    expect(score).toMatchObject({ before: 1, after: 1, total: 2 });
  });
  it("detects new violations, removed names and contrast loss without overwriting baseline", () => {
    const base = {
      elements: [
        {
          selector: "#x",
          tag: "button",
          named: true,
          text: "Buy",
          color: "rgb(20,20,20)",
          background: "rgb(255,255,255)",
          fontSize: 16,
          weight: 400,
        },
      ],
      findings: [],
    } as unknown as ScanSnapshot;
    const next = {
      ...base,
      elements: [
        { ...base.elements[0], named: false, color: "rgb(200,200,200)" },
      ],
      findings: [{ rule: "button-name", selector: "#x", source: "axe" }],
    } as ScanSnapshot;
    expect(regressions(base, next)).toHaveLength(3);
    expect(base.elements[0].named).toBe(true);
    expect(regressions(base, base)).toEqual([]);
  });
  it("requires exact approved result, URL, flag and digest; refuses revoked claims", () => {
    const r = {
      url: "https://example.org/",
      finalUrl: "https://example.org/",
      gate: { passed: true },
      spec: { id: "sample", version: 0, ops: [] },
    } as unknown as SiteResult;
    const a = {
      specDigest: digest(r.spec),
      url: r.finalUrl,
      rollout: 10,
      flag:
        "lift_s2_" +
        digest({ url: r.finalUrl, specId: r.spec.id }).slice(0, 20),
    } as Approval;
    expect(() => approvedBaseline(r, a, r.url)).not.toThrow();
    for (const change of [
      { revoked: true },
      { specDigest: "tampered" },
      { flag: "foreign" },
      { rollout: 0 },
    ])
      expect(() => approvedBaseline(r, { ...a, ...change }, r.url)).toThrow();
    expect(() => approvedBaseline(r, a, "https://other.example/")).toThrow();
  });
});
