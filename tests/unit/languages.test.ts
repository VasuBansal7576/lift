import { describe, expect, it } from "vitest";
import {
  languageCode,
  documentLanguageText,
  languageMatches,
  identifyLanguage,
  scriptsIn,
  repairLanguageMatches,
  elementLanguage,
  type LanguageResult,
} from "../../fixer/languages/core.ts";
import {
  meaningGate,
  numericTokens,
  normaliseDigits,
  negationCount,
  type MeaningInput,
} from "../../fixer/languages/meaning-gate.ts";
import { parseVoices, chooseVoice } from "../../fixer/languages/voices.ts";
import { preferences, sessionTraits } from "../../passport/preferences.ts";
import { speakText } from "../../runtime/l3-responses.js";
import { preferredLanguage } from "../../runtime/language.js";
import { fallbackOps } from "../../fixer/rules.ts";
import { loadConfig } from "../../fixer/config.ts";
import type { ScanSnapshot, ElementEvidence } from "../../fixer/types.ts";
const known = (language: string): LanguageResult => ({
  language,
  candidate: language,
  reliable: true,
  provider: "cld3",
  score: 0.99,
  margin: 0.9,
  scripts: [],
});
const unknown = { ...known("en"), language: null, reliable: false };
const source =
  "Do not pay ₹50 before 2026-12-01. Use https://example.org/form for ACME.";
const good: MeaningInput = {
  source,
  output:
    "2026-12-01 से पहले ₹50 का भुगतान नहीं करें। https://example.org/form का उपयोग करें। ACME।",
  backTranslation: source,
  sourceLanguage: "en",
  targetLanguage: "hi",
  outputLanguage: known("hi"),
  backLanguage: known("en"),
  embeddingSimilarity: 0.95,
  judge: { score: 5, reason: "preserved" },
  protectedEntities: ["ACME"],
  protectedDates: ["2026-12-01"],
};
describe("language-safe repairs", () => {
  it("maps detector ISO codes to real language tags, preserving script", () => {
    expect(languageCode("hin_Deva")).toBe("hi-Deva");
    expect(languageCode("cmn_Hans")).toBe("zh-Hans");
    expect(languageCode("arb_Arab")).toBe("ar-Arab");
    expect(languageCode("und_Latn")).toBeNull();
    expect(languageCode("<script>")).toBeNull();
  });
  it("declines short/ambiguous identification and reports mixed scripts", () => {
    expect(identifyLanguage("OK").reliable).toBe(false);
    expect(scriptsIn("यह एक अच्छा फोन Samsung Galaxy है")).toEqual([
      "Latin",
      "Devanagari",
    ]);
  });
  it("blocks English and uncertain generated text on Hindi, while permitting copied short Hindi", () => {
    expect(repairLanguageMatches("Blue cotton shirt", "hi", known("en"))).toBe(
      false,
    );
    expect(repairLanguageMatches("नीली कमीज़", "hi", unknown)).toBe(false);
    expect(repairLanguageMatches("नाम", "hi", unknown, true)).toBe(true);
    expect(repairLanguageMatches("Search", "hi", unknown, true)).toBe(false);
    expect(repairLanguageMatches("", null, unknown)).toBe(true);
    expect(repairLanguageMatches("Search", "fr", unknown, true)).toBe(false);
    expect(repairLanguageMatches("Email address", "si", unknown, true)).toBe(
      false,
    );
    expect(repairLanguageMatches("ඔබේ සම්පූර්ණ නම", "si", unknown, true)).toBe(
      true,
    );
  });
  it("corrects wrong document language and annotates a clearly foreign passage", () => {
    const scan = {
      lang: "en",
      languageHint: "en",
      language: known("hi"),
      documentText: "",
      elements: [
        {
          selector: "#foreign",
          tag: "p",
          text: "Foreign passage",
          lang: "en",
          langIsDocument: true,
          language: known("fr"),
        },
      ],
      findings: [],
    } as unknown as ScanSnapshot;
    const result = fallbackOps(scan, loadConfig());
    expect(result.ops).toContainEqual({
      op: "setAttribute",
      selector: "html",
      name: "lang",
      value: "hi",
    });
    expect(result.ops).toContainEqual({
      op: "setAttribute",
      selector: "#foreign",
      name: "lang",
      value: "fr",
    });
  });
  it("uses corrected document language instead of wrong inherited lang for an image", () => {
    expect(
      elementLanguage({ lang: "en", langIsDocument: true } as ElementEvidence, {
        lang: "en",
        language: known("hi"),
      }),
    ).toBe("hi");
    expect(
      elementLanguage(
        { lang: "ar", langIsDocument: false } as ElementEvidence,
        { lang: "en", language: known("hi") },
      ),
    ).toBe("ar");
  });
});
describe("multilingual meaning tripwires", () => {
  it("normalises Indian, Arabic and fullwidth digits; uses exact number tokens", () => {
    expect(normaliseDigits("५ ٥ ۵ ৫ ５")).toBe("5 5 5 5 5");
    expect(numericTokens("500 and 50")).toEqual(["500", "50"]);
  });
  it("passes complete evidence, then blocks a judge's 5 when 50 changes to 500", () => {
    expect(meaningGate(good).pass).toBe(true);
    expect(
      meaningGate({
        ...good,
        source: "Do not pay 50 rupees.",
        output: "50 रुपये का भुगतान नहीं करें।",
        backTranslation: "Do not pay 50 dollars.",
        protectedEntities: [],
        protectedDates: [],
      }).hardFails,
    ).toContain("number-unit-changed-in-back-translation");
    expect(
      meaningGate({ ...good, output: good.output.replace("₹50", "₹500") })
        .hardFails,
    ).toContain("numbers-changed-in-output");
  });
  it("blocks missing URL, currency, negation, dates and protected native-script names", () => {
    for (const mutation of [
      { output: good.output.replace("https://example.org/form", "") },
      { output: good.output.replace("₹", "$") },
      { output: good.output.replace("नहीं", "") },
      { backTranslation: source.replace("2026-12-01", "2026-12-02") },
      { protectedEntities: ["राजेश"] },
    ])
      expect(meaningGate({ ...good, ...mutation }).pass).toBe(false);
  });
  it("fails closed without embeddings, reliable language, judge or supported negation data", () => {
    for (const mutation of [
      { embeddingSimilarity: null },
      { outputLanguage: unknown },
      { judge: null },
      { targetLanguage: "zz" },
    ])
      expect(meaningGate({ ...good, ...mutation }).pass).toBe(false);
    expect(negationCount("अनुमति नहीं है", "hi")).toBe(1);
    expect(negationCount("यह नया है", "hi")).toBe(0);
    expect(negationCount("لا تدفع", "ar")).toBe(1);
    expect(negationCount("購入できません", "ja")).toBe(1);
  });
});
describe("voices and coarse preferences", () => {
  const voices = parseVoices(
    "Lekha hi_IN # नमस्ते\nMajed ar_001 # مرحبا\nEddy (Japanese (Japan)) ja_JP # こんにちは\nAlbert en_US # Hello",
  );
  it("matches exact or base language, never defaults to an English voice", () => {
    expect(chooseVoice("hi", voices)?.name).toBe("Lekha");
    expect(chooseVoice("ar-SA", voices)?.name).toBe("Majed");
    expect(chooseVoice("ja", voices)?.name).toContain("Eddy");
    expect(chooseVoice("sw", voices)).toBeNull();
  });
  it("sends only a transient coarse preference, with explicit preference first", () => {
    expect(preferredLanguage("hi-IN", ["en-US"])).toBe("hi");
    expect(preferredLanguage("", ["ar-SA", "en-US"])).toBe("ar");
    expect(preferredLanguage("person@example.com", [])).toBeNull();
    expect(
      sessionTraits(preferences({ preferredLanguage: "hi-IN" }), ["en-US"]),
    ).toContainEqual({
      trait_key: "lift_lang",
      trait_value: "hi",
      transient: true,
    });
    expect(
      JSON.stringify(
        sessionTraits(preferences({ preferredLanguage: "hi-IN" }), ["en-US"]),
      ),
    ).not.toContain("IN");
  });
});

it("rejects an explicit wrong writing system without inventing a region correction", () => {
  expect(languageMatches("hi-Latn", "hi-Deva")).toBe(false);
  expect(languageMatches("hi-IN", "hi-Deva")).toBe(true);
  expect(languageMatches("zh-Hant", "zh-Hans")).toBe(false);
});

it("shares native browser speech selection with the merged Passport summary shortcut", () => {
  const spoken: any[] = [];
  const hindi = { lang: "hi-IN", name: "Native Hindi" };
  const win = {
    speechSynthesis: {
      getVoices: () => [hindi, { lang: "en-US", name: "English" }],
      cancel: () => {},
      speak: (u: any) => spoken.push(u),
    },
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
  };
  expect(speakText(win, "सारांश पढ़ें", "hi")).toBe(true);
  expect(spoken[0].voice).toBe(hindi);
  expect(spoken[0].lang).toBe("hi");
  expect(speakText(win, "اقرأ الملخص", "ar")).toBe(false);
  expect(speakText(win, "Unknown", "und")).toBe(false);
  expect(spoken).toHaveLength(1);
});

it("does not treat a country selector enumeration as prose when the visible prose sample is empty", () => {
  expect(
    documentLanguageText({
      languageSample: "",
      documentText: "Country lists are not prose",
      elements: [],
      title: "",
    }),
  ).toBe("");
});
