import { expect, test } from "@playwright/test";
import { gateCandidate } from "../../orchestrator/src/agents/gatekeeper.ts";
import { runScanMutateGate } from "../../orchestrator/src/conductor.ts";

test.describe.configure({ timeout: 180_000 });

test("gatekeeper rejects a hostile variant before any traffic", async ({ browser }) => {
  const port = Number(process.env.LIFT_PORT || 4174);
  const result = await runScanMutateGate(`http://127.0.0.1:${port}/checkout`);
  expect(result.gated.length).toBeGreaterThan(1);

  const hostile = result.rejected.find((item) => item.specId.includes("bad-contrast"));
  expect(hostile, "hostile contrast candidate must be rejected").toBeTruthy();
  expect(hostile?.passed).toBe(false);
  expect(hostile?.apply.ok, "rendered contrast must be rejected by the runtime").toBe(false);
  expect(hostile?.reason).toMatch(/runtime backstop:.*contrast/i);

  const semantic = await gateCandidate(
    `http://127.0.0.1:${port}/checkout`,
    { spec: { id: "axe-invalid-aria", version: 0, ops: [
      { op: "setAttribute", selector: "p.lede", name: "aria-required", value: "true" },
    ] }, title: "Invalid ARIA canary", kind: "canary-reject", fromRules: ["aria-allowed-attr"] },
    result.gated[0].baseline,
    browser,
  );
  expect(semantic.apply.ok, semantic.apply.error).toBe(true);
  expect(semantic.passed).toBe(false);
  expect(semantic.after.ruleIds).toContain("aria-allowed-attr");
  expect(semantic.reason).toMatch(/added axe rules:.*aria-allowed-attr/);

  const full = result.passed.find((item) => item.specId === "full-v1");
  expect(full, "full treatment spec should pass the axe gate").toBeTruthy();
  expect(full?.after.violationCount).toBeLessThanOrEqual(full?.baseline.violationCount ?? 99);
});
