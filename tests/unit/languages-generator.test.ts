import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LanguageGenerator } from "../../fixer/languages/generate.ts";
vi.mock("../../fixer/languages/embeddings.ts", () => ({
  labseSimilarities: vi.fn(async () => [0.99]),
}));
const dirs: string[] = [];
const cache = () => {
  const p = mkdtempSync(join(tmpdir(), "lift-languages-model-"));
  dirs.push(p);
  return p;
};
afterEach(() => {
  dirs.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true }));
});
const source =
  "You must not pay ₹50 before December 2026. Keep all documents and submit the application through https://example.org/form. The service is available to every citizen. Read all instructions and conditions before you apply for assistance.";
function cloud(values: unknown[]) {
  return vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(values.shift()) }] } },
          ],
        }),
        { headers: { "content-type": "application/json" } },
      ),
  );
}
describe("multilingual provider safety (mock provider and embeddings, real language ID)", () => {
  it("serves only complete gated evidence and reuses the exact model/prompt cache", async () => {
    const fetchImpl = cloud([
      { text: source },
      { text: source },
      { score: 5, reason: "Same content" },
    ]);
    const dir = cache();
    const first = await new LanguageGenerator("gemma-unit-test", dir, 3, {
      fetchImpl,
      apiKey: "test-only",
    }).rewrite(source, "en", "en");
    expect(first.gate?.pass, JSON.stringify(first)).toBe(true);
    expect(first.text).toBe(source);
    const second = new LanguageGenerator("gemma-unit-test", dir, 0, {
      fetchImpl,
      apiKey: "",
    });
    expect((await second.rewrite(source, "en", "en")).text).toBe(source);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(second.calls).toBe(0);
  });
  it("withholds English proposed for Hindi even when the judge and embedding approve", async () => {
    const fetchImpl = cloud([
      { text: source },
      { text: source },
      { score: 5, reason: "Mistaken approval" },
    ]);
    const result = await new LanguageGenerator("gemma-unit-test", cache(), 3, {
      fetchImpl,
      apiKey: "test-only",
    }).rewrite(source, "en", "hi");
    expect(result.text).toBeNull();
    expect(result.gate?.hardFails).toContain(
      "wrong-or-unknown-output-language",
    );
  });
  it("rejects a copied ellipsis instead of treating it as generated content", async () => {
    const generator = new LanguageGenerator("gemma-unit-test", cache(), 1, {
      fetchImpl: cloud([{ text: "..." }]),
      apiKey: "test-only",
    });
    await expect(
      generator.text("Write the complete requested passage"),
    ).rejects.toThrow("text schema");
  });
  it("preserves the earlier English-to-Hindi instruction gate even when the generic judge approves", async () => {
    const original =
      "You must submit the application through the official website. Keep the original documents with you. Read all the conditions carefully before you apply for assistance. This service is available to every citizen of the country.";
    const hindi =
      "आधिकारिक वेबसाइट पर आवेदन के बारे में पढ़ें। अपने मूल दस्तावेज़ अपने पास रखें। सहायता के लिए आवेदन करने से पहले सभी शर्तों को ध्यान से पढ़ें। यह सेवा देश के प्रत्येक नागरिक के लिए उपलब्ध है।";
    const changed =
      "You can read about the application through the official website. Keep the original documents with you. Read all the conditions carefully before you apply for assistance. This service is available to every citizen of the country.";
    const generator = new LanguageGenerator("gemma-unit-test", cache(), 3, {
      fetchImpl: cloud([
        { text: hindi },
        { text: changed },
        { score: 5, reason: "Mistaken approval" },
      ]),
      apiKey: "test-only",
    });
    const result = await generator.rewrite(original, "en", "hi");
    expect(result.text).toBeNull();
    expect(result.gate?.hardFails).toContain("hindi:instruction-lost");
  });
  it("stops on quota failure and never emits an English rewrite fallback", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 429 }));
    const generator = new LanguageGenerator("gemma-unit-test", cache(), 9, {
      fetchImpl,
      apiKey: "test-only",
    });
    expect((await generator.rewrite(source, "en", "hi")).text).toBeNull();
    expect((await generator.rewrite(source, "en", "ar")).text).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("refuses unfinished local responses and never pulls or changes the approved model", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith("/api/tags")
        ? new Response(
            JSON.stringify({
              models: [{ name: "qwen2.5:3b", digest: "unit-installed-model" }],
            }),
          )
        : new Response(
            JSON.stringify({
              done: true,
              done_reason: "length",
              response: '{"text":"unfinished"}',
            }),
          ),
    );
    const generator = new LanguageGenerator("qwen2.5:3b", cache(), 3, {
      fetchImpl,
      provider: "ollama",
      deferEmbeddings: true,
    });
    const result = await generator.rewrite(source, "en", "hi");
    expect(result.text).toBeNull();
    expect(result.unevaluated).toContain("unfinished");
    expect(
      fetchImpl.mock.calls.every(([url]) =>
        String(url).startsWith("http://127.0.0.1:4148/"),
      ),
    ).toBe(true);
    expect(
      fetchImpl.mock.calls.some(([url]) => String(url).includes("pull")),
    ).toBe(false);
    expect(
      () =>
        new LanguageGenerator("unapproved:7b", cache(), 3, {
          provider: "ollama",
        }),
    ).toThrow("approved");
  });
});
