import { it, expect } from "vitest";
import { adjustCsp } from "../../edge/lib/csp.js";
it("allows independent L3 evaluation without weakening script policy", () => {
  const policy = adjustCsp(
    "default-src 'self'; script-src 'nonce-demo' 'strict-dynamic'; connect-src 'self'",
    {
      flagsmithOrigin: "https://one.example",
      additionalConnectOrigins: ["https://two.example"],
      scriptNonce: "demo",
    },
  );
  expect(policy).toContain("https://two.example");
  expect(policy).toContain("'strict-dynamic'");
  expect(policy).not.toContain("unsafe-inline");
});
