import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it, expect, vi } from "vitest";
import { plainSummary, validSummary } from "../../scripts/l3-summary.mjs";
const dirs: string[] = [];
const cache = () => {
  const p = mkdtempSync(join(tmpdir(), "lift-l3-summary-"));
  dirs.push(p);
  return p;
};
afterEach(() => {
  dirs.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true }));
});
it("retains a short uncertain excerpt without calling the model or inventing English", async () => {
  const fetchImpl = vi.fn(async () => new Response("", { status: 429 }));
  const dir = cache();
  const opts = {
    fetchImpl,
    model: "unit-test-model",
    cacheDir: dir,
    apiKey: "unit-test-only",
  };
  const first = await plainSummary("A public article excerpt", opts);
  expect(validSummary(first)).toBe(true);
  expect(first.source).toContain("fallback");
  await plainSummary("A public article excerpt", opts);
  expect(fetchImpl.mock.calls.length).toBe(0);
  expect(first.text).toBe("A public article excerpt");
  expect(readFileSync(join(dir, readdirSync(dir)[0]!), "utf8")).not.toContain(
    "Api-Key",
  );
  expect(validSummary({ source: "AI", text: null })).toBe(false);
});
