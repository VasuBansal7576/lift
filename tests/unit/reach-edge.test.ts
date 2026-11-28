import { afterEach, expect, it } from "vitest";
import { reachDigest } from "../../runtime/reach-schema.js";
import { handleRequest } from "../../edge/lib/handler.js";
import {
  documentRequest,
  flagsPayload,
  installEdgeFetch,
  mockEnv,
  originHtml,
  restoreFetch,
} from "./edge-test-helpers.ts";
afterEach(restoreFetch);
async function payload(origin = "http://origin.test") {
  const content = {
    version: 1,
    origin,
    pathname: "/",
    search: "",
    blocks: [
      {
        selector: "main > p",
        original: "Original paragraph",
        variants: { easy: "A short paragraph." },
      },
    ],
    captions: [],
  };
  return {
    ...content,
    gate: {
      passed: true,
      newViolations: 0,
      variants: ["easy", "original"],
      digest: await reachDigest(content),
    },
  };
}
it("injects reach only for an assigned, audited spec", async () => {
  const reach = await payload();
  const env = mockEnv();
  await env.SPECS.put(
    "reach-test",
    JSON.stringify({ id: "reach-test", version: 0, ops: [], reach }),
  );
  installEdgeFetch({
    originBody: originHtml(),
    flagsmith: flagsPayload("reach-test"),
  });
  const response = await handleRequest(
    documentRequest("http://edge.test/"),
    env,
  );
  expect(await response.text()).toContain("/__lift/runtime/reach-runtime.js");
  expect(response.headers.get("cache-control")).toContain("no-store");
});
it("returns untouched original bytes for modified reach content", async () => {
  const reach = await payload();
  reach.blocks[0].variants.easy = "Changed after audit";
  const env = mockEnv();
  await env.SPECS.put(
    "reach-test",
    JSON.stringify({ id: "reach-test", version: 0, ops: [], reach }),
  );
  installEdgeFetch({
    originBody: originHtml(),
    flagsmith: flagsPayload("reach-test"),
  });
  const response = await handleRequest(
    documentRequest("http://edge.test/"),
    env,
  );
  expect(await response.text()).toBe(originHtml());
  expect(response.headers.get("server-timing")).toContain("reach-gate");
});
it("refuses a valid reach audit for another upstream origin", async () => {
  const reach = await payload("https://other.test");
  const env = mockEnv();
  await env.SPECS.put(
    "reach-test",
    JSON.stringify({ id: "reach-test", version: 0, ops: [], reach }),
  );
  installEdgeFetch({
    originBody: originHtml(),
    flagsmith: flagsPayload("reach-test"),
  });
  const response = await handleRequest(
    documentRequest("http://edge.test/"),
    env,
  );
  expect(await response.text()).toBe(originHtml());
});
