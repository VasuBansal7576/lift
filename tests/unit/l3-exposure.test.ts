import { it, expect } from "vitest";
import { exposureFromEvaluation } from "../../scripts/l3-exposure.mjs";
it("sends the returned enrolled variant key, independent of the feature value", () => {
  const flag = {
    enabled: true,
    variant: "control",
    feature_state_value: '{"adapt":false}',
    metadata: { experiment: { id: 1742, in_experiment: true } },
  };
  expect(exposureFromEvaluation(flag, "session")).toEqual({
    identifier: "session",
    value: "control",
    metadata: { simulated: true, experiment_id: 1742 },
  });
  expect(
    exposureFromEvaluation(
      { ...flag, feature_state_value: "arbitrary-json" },
      "session",
    ).value,
  ).toBe("control");
  expect(() =>
    exposureFromEvaluation({ ...flag, variant: null }, "session"),
  ).toThrow();
});
