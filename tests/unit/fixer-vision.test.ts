import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig } from "../../fixer/config.ts";
import { cleanCaption, composeAlt } from "../../fixer/alt-compose.ts";
import { gateModelAlt, OllamaVisionProvider } from "../../fixer/vision.ts";
describe("Pluggable local vision quality and cache", () => {
  it("rejects generic, long and OCR-contradicting captions", () => {
    const c = loadConfig();
    for (const text of [
      "an image of",
      "a picture",
      "unknown",
      "red flower ".repeat(20),
      "<script>alert(1)</script>",
    ])
      expect(gateModelAlt(text, c).text).toBeNull();
    expect(
      gateModelAlt("White HOME letters on a blue sign", c, "HOME").text,
    ).toContain("HOME");
    expect(gateModelAlt("A green entry sign", c, "NO ENTRY").text).toBeNull();
    expect(
      gateModelAlt("A red flower with a yellow centre", c).text,
    ).not.toBeNull();
  });
  it("composes purpose-aware alt without boilerplate, slugs or duplicate labels", () => {
    const c = loadConfig();
    expect(
      cleanCaption("\n The image shows a close-up view of a white flower. "),
    ).toBe("A white flower");
    expect(
      gateModelAlt("The image shows a white square with a gray border", c).text,
    ).toBeNull();
    expect(gateModelAlt("A green entry sign", c, "NO ENTRY").text).toBeNull();
    expect(
      gateModelAlt("A woman wearing a white dress", c, "DAWN Bags Shoes").text,
    ).toBe("A woman wearing a white dress");
    expect(
      composeAlt(
        'The image features the words "Acme" in red',
        { isLogo: true, home: true },
        125,
      ).text,
    ).toBe("Acme home");
    expect(
      composeAlt(
        "In the image, a young woman stands outdoors",
        { purpose: "Arianna Doss named 2027 Rhodes Scholar" },
        125,
      ).text,
    ).toBe("Arianna Doss named 2027 Rhodes Scholar");
    expect(
      composeAlt("A brown leather bag", { productName: "Everyday tote" }, 125)
        .text,
    ).toBe("Everyday tote — brown leather bag");
    expect(
      composeAlt(
        "Blue hiking boots",
        { purpose: "Blue hiking boots", linkText: "Blue hiking boots" },
        125,
      ).decorative,
    ).toBe(true);
    expect(
      composeAlt(
        "A red flower",
        { purpose: "Read more", linkText: "Read more" },
        125,
      ).decorative,
    ).not.toBe(true);
  });
  it("serialises image requests and reuses the model/image/prompt cache", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lift-local-vision-"));
    const c = loadConfig();
    let active = 0,
      max = 0,
      generations = 0;
    const mock = async (url: any, init: any) => {
      if (String(url).endsWith("/api/tags"))
        return new Response(
          JSON.stringify({
            models: [{ name: "moondream:latest", digest: "a".repeat(64) }],
          }),
        );
      const body = JSON.parse(init.body);
      expect(body.images).toHaveLength(1);
      expect(body.options.num_thread).toBeLessThanOrEqual(2);
      expect(init.headers.Authorization).toBeUndefined();
      active++;
      max = Math.max(max, active);
      generations++;
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return new Response(
        JSON.stringify({
          done: true,
          response: "A red flower with yellow petals",
        }),
      );
    };
    try {
      const p = new OllamaVisionProvider(c, dir, mock as typeof fetch);
      const image = Buffer.from("synthetic test image bytes");
      const [a, b] = await Promise.all([p.describe(image), p.describe(image)]);
      expect(a.text).toContain("flower");
      expect(b.cached).toBe(true);
      expect(generations).toBe(1);
      expect(max).toBe(1);
      expect(a.source).toBe("model (local): moondream");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("refuses a remote local-provider endpoint", () => {
    const c = loadConfig();
    c.vision.local.baseUrl = "https://remote.example";
    expect(() => new OllamaVisionProvider(c, tmpdir())).toThrow("loopback");
  });
});
