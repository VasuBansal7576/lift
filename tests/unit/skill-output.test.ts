import { describe, expect, it } from "vitest";
import { compactForAgent } from "../../selfhost/src/skill-output.ts";

describe("compactForAgent", () => {
  it("keeps decision fields: ok, dryRun, rejected, reason, ids and false booleans", () => {
    const out = compactForAgent({
      ok: false,
      dryRun: true,
      rejected: false,
      reason: "PASS",
      experimentId: 0,
      via: null,
      addedIds: [],
    }) as Record<string, unknown>;
    expect(out).toEqual({ ok: false, dryRun: true, rejected: false, reason: "PASS", experimentId: 0 });
  });

  it("drops null, undefined, empty strings, empty arrays and empty objects", () => {
    expect(compactForAgent({ a: null, b: undefined, c: "", d: [], e: {}, f: 1 })).toEqual({ f: 1 });
  });

  it("summarises arrays longer than three items to count plus the first three", () => {
    const items = [1, 2, 3, 4, 5].map((n) => ({ id: `rule-${n}` }));
    expect(compactForAgent({ violations: items })).toEqual({
      violations: { count: 5, first: [{ id: "rule-1" }, { id: "rule-2" }, { id: "rule-3" }] },
    });
  });

  it("leaves arrays of three or fewer items intact", () => {
    expect(compactForAgent({ increased: [{ id: "a" }, { id: "b" }] })).toEqual({
      increased: [{ id: "a" }, { id: "b" }],
    });
  });

  it("keeps the chance_to_win per-arm map", () => {
    expect(compactForAgent({ chance_to_win: { control: 0.04, treatment: 0.96 } })).toEqual({
      chance_to_win: { control: 0.04, treatment: 0.96 },
    });
  });
});
