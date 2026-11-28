import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerFlag, type FlagConnection } from "../../fixer/flags.ts";
import { validateModelValue } from "../../fixer/llm-schema.ts";
const c: FlagConnection = {
  apiUrl: "https://flags.example/api/v1/",
  adminUrl: "https://flags.example/api/v1/",
  environmentKey: "public-client",
  projectId: "1",
  token: "test-token",
};
afterEach(() => vi.unstubAllGlobals());
describe("Dedicated owner rollout", () => {
  it("updates and verifies v2 allocation, selecting the environment default over an identity override", async () => {
    let pct = 0;
    const requests: { url: string; body: any }[] = [];
    const flag = new OwnerFlag("https://site.example/", "spec-test", c);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (raw: string, init: any) => {
        const url = String(raw),
          body = init.body ? JSON.parse(init.body) : undefined;
        requests.push({ url, body });
        if (url.includes("/__future__/")) {
          expect(body.environment_default.value).toEqual({
            type: "string",
            value: "control",
          });
          pct = body.environment_default.variants[0].weight;
          return new Response("{}");
        }
        if (url.includes("/mv-options/"))
          return new Response(
            JSON.stringify([{ id: 44, string_value: "spec-test" }]),
          );
        if (url.includes("/featurestates/"))
          return new Response(
            JSON.stringify([
              { id: 999, identity: 5, multivariate_feature_state_values: [] },
              {
                id: 64,
                identity: null,
                feature_segment: null,
                enabled: true,
                multivariate_feature_state_values: [
                  {
                    id: 10,
                    multivariate_feature_option: 44,
                    percentage_allocation: pct,
                  },
                ],
              },
            ]),
          );
        return new Response(
          JSON.stringify([
            {
              id: 31,
              name: flag.name,
              description: "Lift S2 owner-managed spec-test",
            },
          ]),
        );
      }),
    );
    expect((await flag.ensure()).rollout).toBe(0);
    expect((await flag.rollout(10)).rollout).toBe(10);
    expect((await flag.rollout(0)).rollout).toBe(0);
    expect(requests.some((r) => r.url.includes("/featurestates/999/"))).toBe(
      false,
    );
  });
  it("rejects foreign ownership rather than taking over an existing flag", async () => {
    const flag = new OwnerFlag("https://site.example/", "spec-test", c);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify([
              { id: 31, name: flag.name, description: "Other owner" },
            ]),
          ),
      ),
    );
    await expect(flag.ensure()).rejects.toThrow("foreign");
  });
  it("schema-validates cached and new model JSON, including bounded labels and language", () => {
    expect(() =>
      validateModelValue({ text: "Photo of a blue cup" }, "image"),
    ).not.toThrow();
    expect(() =>
      validateModelValue(
        { lang: "en", labels: [{ selector: "0", text: "Email" }] },
        "context",
      ),
    ).not.toThrow();
    for (const value of [
      { lang: "en", labels: [{ selector: "body", text: "Email" }] },
      { lang: "en", labels: null },
      { lang: "en", labels: [], script: "alert(1)" },
    ])
      expect(() => validateModelValue(value, "context")).toThrow("schema");
    expect(() =>
      validateModelValue({ text: "x".repeat(301) }, "image"),
    ).toThrow("schema");
  });
});
