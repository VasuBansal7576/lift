import { LanguageGenerator } from "../languages/generate.ts";
import { identifyLanguages, baseLanguage } from "../languages/id.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export const hash = (x: unknown) =>
  createHash("sha256")
    .update(Buffer.isBuffer(x) ? x : JSON.stringify(x))
    .digest("hex");
export function reachConfig(file?: string) {
  const c = {
    ...JSON.parse(
      readFileSync(new URL("./config.json", import.meta.url), "utf8"),
    ),
    ...(file ? JSON.parse(readFileSync(file, "utf8")) : {}),
  };
  if (
    !/^http:\/\/127\.0\.0\.1:4148\/?$/.test(c.endpoint) ||
    typeof c.model !== "string" ||
    !/^[a-z0-9.:-]+$/i.test(c.model) ||
    !Array.isArray(c.reviewedHindi) ||
    c.reviewedHindi.some((h: string) => !/^sha256:[a-f0-9]{64}$/.test(h)) ||
    !Array.isArray(c.languages) ||
    c.languages.some((s: string) => s !== "hi") ||
    (c.preferredLanguage && !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(c.preferredLanguage)) ||
    (c.multilingualModel && !/^[a-z0-9.:-]+$/i.test(c.multilingualModel)) ||
    (c.multilingualProvider && !["gemini", "ollama"].includes(c.multilingualProvider))
  )
    throw Error("Only the shared loopback model and reviewed Hindi supported");
  for (const [key, lo, hi] of [
    ["maxBlocks", 1, 10],
    ["minWords", 10, 100],
    ["maxChars", 200, 3000],
    ["timeoutMs", 1000, 180000],
    ["maxTokens", 200, 3000],
    ["threads", 1, 2],
    ["maxLoad", 1, 8],
  ] as const)
    if (!Number.isFinite(c[key]) || c[key] < lo || c[key] > hi)
      throw Error("Invalid reach config " + key);
  return c;
}
export function readability(text: string) {
  const words = text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || [];
  const sentences = Math.max(1, (text.match(/[.!?]+(?:\s|$)/g) || []).length);
  const syllables = words.reduce(
    (n, w) =>
      n +
      Math.max(
        1,
        (
          w
            .toLowerCase()
            .replace(/e$/, "")
            .match(/[aeiouy]+/g) || []
        ).length,
      ),
    0,
  );
  return {
    words: words.length,
    sentences,
    wordsPerSentence: +(words.length / sentences).toFixed(2),
    fleschApprox: +(
      206.835 -
      (1.015 * words.length) / sentences -
      (84.6 * syllables) / Math.max(1, words.length)
    ).toFixed(2),
  };
}
export async function rewrite(
  original: string,
  c: ReturnType<typeof reachConfig>,
  suppliedGenerator?: LanguageGenerator,
) {
  const [identified] = await identifyLanguages([original]);
  if (!identified.language) throw Error("Easy-read source language uncertain; original retained");
  const generator = suppliedGenerator || new LanguageGenerator(c.multilingualModel, c.cacheDir + "/multilingual", 6, { provider: c.multilingualProvider || "gemini" });
  const easyResult = await generator.rewrite(original, identified.language, c.preferredLanguage || identified.language);
  if (!easyResult.text) throw Error("Easy-read meaning gate rejected output: " + (easyResult.unevaluated || easyResult.gate?.hardFails.join(", ")));
  const easy = { text: easyResult.text, cached: generator.calls === 0 };
  const hiResult = c.languages.includes("hi") ? await generator.rewrite(original, identified.language, "hi") : undefined;
  if (hiResult && !hiResult.text) throw Error("Hindi meaning gate rejected output: " + (hiResult.unevaluated || hiResult.gate?.hardFails.join(", ")));
  const hi = hiResult?.text ? { text: hiResult.text, cached: generator.calls === 0 } : undefined;
  return {
    variantLanguages: { easy: c.preferredLanguage || identified.language, ...(hi ? { hi: "hi" } : {}) },
    variants: { easy: easy.text, ...(hi ? { hi: hi.text } : {}) },
    provider: easyResult.model,
    meaningGate: easyResult.gate,
    cached: easy.cached && (!hi || hi.cached),
    before: baseLanguage(identified.language) === "en" ? readability(original) : null,
    after: baseLanguage(c.preferredLanguage || identified.language) === "en" ? readability(easy.text) : null,
  };
}
