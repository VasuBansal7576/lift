import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
const { rewrite } = vi.hoisted(() => ({ rewrite: vi.fn() }));
vi.mock("../../fixer/languages/generate.ts", () => ({
  LanguageGenerator: class {
    rewrite = rewrite;
  },
}));
vi.mock("../../fixer/languages/id.ts", async (original) => ({
  ...(await original<typeof import("../../fixer/languages/id.ts")>()),
  identifyLanguages: async () => [{ language: "en", reliable: true }],
}));
const { plainSummary } = await import("../../scripts/l3-summary.mjs");
const dirs: string[] = [];
const cache = () => {
  const dir = mkdtempSync(join(tmpdir(), "lift-language-summary-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
  rewrite.mockReset();
});
const source = "Do not pay before you apply. Keep your original documents.";
const hi = "आवेदन करने से पहले भुगतान न करें। अपने मूल दस्तावेज़ रखें।";
it("keeps the source when a technically gated Hindi summary has no exact bilingual review", async () => {
  rewrite.mockResolvedValue({
    text: hi,
    model: "mock-only",
    gate: { pass: true },
  });
  const result = await plainSummary(source, {
    cacheDir: cache(),
    preferredLanguage: "hi",
  });
  expect(result.text).toBe(source);
  expect(result.extractive).toBe(true);
  expect(result.source).toContain("exact-output bilingual review");
});
it("requires the exact source/output review and partitions caches by that review", async () => {
  rewrite.mockResolvedValue({
    text: hi,
    model: "mock-only",
    gate: { pass: true },
  });
  const cacheDir = cache();
  await plainSummary(source, { cacheDir, preferredLanguage: "hi" });
  const review =
    "sha256:" +
    createHash("sha256")
      .update(JSON.stringify({ original: source, hi }))
      .digest("hex");
  const result = await plainSummary(source, {
    cacheDir,
    preferredLanguage: "hi",
    reviewedHindi: [review],
  });
  expect(result.text).toBe(hi);
  expect(result.language).toBe("hi");
  expect(result.extractive).toBe(false);
  rewrite.mockResolvedValue({
    text: hi + " बदला",
    model: "mock-only",
    gate: { pass: true },
  });
  const changed = await plainSummary(source + " Changed source.", {
    cacheDir,
    preferredLanguage: "hi",
    reviewedHindi: [review],
  });
  expect(changed.extractive).toBe(true);
});
it("retains the original when any preferred-language rewrite is rejected", async () => {
  rewrite.mockResolvedValue({ text: null, gate: { pass: false } });
  const result = await plainSummary(source, {
    cacheDir: cache(),
    preferredLanguage: "ar",
  });
  expect(result.text).toBe(source);
  expect(result.language).toBe("en");
  expect(result.extractive).toBe(true);
});
