import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { homedir } from "node:os";
import { LanguageGenerator } from "../fixer/languages/generate.ts";
import { identifyLanguages, languageCode, baseLanguage } from "../fixer/languages/id.ts";
const config = JSON.parse(readFileSync(new URL("../runtime/l3-config.json", import.meta.url), "utf8")).summary;
const defaultCacheDir = resolve(homedir(), "Desktop/lift-ops/llm-cache/s4");
export function validSummary(result) {
  return !!(result && typeof result.source === "string" && typeof result.text === "string" && result.text.trim().length > 0 && result.text.length <= 6000);
}
export async function plainSummary(text, { fetchImpl = fetch, model = config.model, cacheDir = defaultCacheDir, apiKey, preferredLanguage = "", reviewedHindi = /** @type {string[]} */ ([]), provider = "gemini" } = {}) {
  text = String(text || "").slice(0, config.maxInputChars);
  if (!text.trim()) throw Error("No article excerpt; original retained");
  const key = createHash("sha256").update(JSON.stringify({ version: 3, model, text, preferredLanguage, reviewedHindi, provider })).digest("hex");
  const path = resolve(cacheDir, key + ".json");
  if (existsSync(path)) {
    try {
      const cached = JSON.parse(readFileSync(path, "utf8"));
      if (validSummary(cached.result) && Date.now() - cached.createdAt < config.fallbackCacheMs && (cached.result.extractive || cached.result.gate?.pass)) return cached.result;
    } catch { /* revalidate, never trust an older English-only summary */ }
  }
  const [identified] = await identifyLanguages([text]);
  const sourceLanguage = identified.language;
  const target = languageCode(preferredLanguage) || sourceLanguage;
  let result = { source: "Source excerpt fallback (not an AI rewrite)", text, language: sourceLanguage, extractive: true, gate: null };
  if (sourceLanguage && target) {
    const generator = new LanguageGenerator(model, resolve(cacheDir, "multilingual"), 3, { fetchImpl, apiKey, provider });
    const candidate = await generator.rewrite(text, sourceLanguage, target);
    const hindiDigest = candidate.text ? "sha256:" + createHash("sha256").update(JSON.stringify({ original: text, hi: candidate.text })).digest("hex") : "";
    const hindiAllowed = baseLanguage(target) !== "hi" || reviewedHindi.includes(hindiDigest);
    if (candidate.text && candidate.gate?.pass && hindiAllowed) result = { source: `${provider === "ollama" ? "Local" : "Gemini API"} · ${candidate.model} easy-read (AI generated; automatic meaning gate)`, text: candidate.text, language: target, extractive: false, gate: candidate.gate };
    else result.source = !hindiAllowed ? "Source excerpt fallback (Hindi rewrite awaits exact-output bilingual review)" : "Source excerpt fallback (requested rewrite unavailable or meaning gate rejected it)";
  }
  mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
  writeFileSync(path, JSON.stringify({ model, promptHash: key, createdAt: Date.now(), result }), { mode: 0o600 });
  return result;
}
