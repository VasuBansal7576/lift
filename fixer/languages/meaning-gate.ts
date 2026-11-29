import { readFileSync, readdirSync } from "node:fs";
import {
  baseLanguage,
  languageMatches,
  languageConfig,
  type LanguageResult,
} from "./id.ts";
const negations: Record<string, { tokens: string[]; mode: string }> =
  Object.fromEntries(
    readdirSync(new URL("./negations/", import.meta.url))
      .filter((f) => /^[a-z]{2,3}\.json$/.test(f))
      .map((f) => [
        f.slice(0, -5),
        JSON.parse(
          readFileSync(new URL("./negations/" + f, import.meta.url), "utf8"),
        ),
      ]),
  );
// Unicode Nd blocks: normalise decimal digits without substring comparisons (5 is not 500).
const zeroes = [
  0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66,
  0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0, 0x1810,
  0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620,
  0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10, 0x104a0, 0x11066,
  0x110f0, 0x11136, 0x111d0, 0x112f0, 0x11450, 0x114d0, 0x11650, 0x116c0,
  0x11730, 0x118e0, 0x11950, 0x11c50, 0x11d50, 0x11da0, 0x16a60, 0x16ac0,
  0x16b50, 0x1e140, 0x1e2f0, 0x1e950,
];
export function normaliseDigits(text: string): string {
  return text.normalize("NFKC").replace(/\p{Nd}/gu, (d) => {
    const cp = d.codePointAt(0)!;
    const zero = zeroes.find((z) => cp >= z && cp < z + 10);
    return zero === undefined ? d : String(cp - zero);
  });
}
export function numericTokens(text: string): string[] {
  return normaliseDigits(text).match(/\d+(?:[.,٫٬]\d+)*/g) || [];
}
export function numberUnitPairs(text: string): string[] {
  return [
    ...normaliseDigits(text).matchAll(/(\d+(?:[.,]\d+)*)\s*([\p{L}\p{M}]+)/gu),
  ].map((m) => `${m[1]}:${m[2].toLowerCase()}`);
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function negationCount(text: string, lang: string): number | null {
  const lexicon = negations[baseLanguage(lang) || ""];
  if (!lexicon) return null;
  const compact = lexicon.mode === "substring";
  const re = new RegExp(
    (compact ? "" : "(?<![\\p{L}\\p{M}])") +
      "(?:" +
      lexicon.tokens
        .map(escape)
        .sort((a, b) => b.length - a.length)
        .join("|") +
      ")" +
      (compact ? "" : "(?![\\p{L}\\p{M}])"),
    "giu",
  );
  return (text.normalize("NFC").match(re) || []).length;
}
export function namedMonths(text: string, lang: string): string[] {
  const names: string[] = [];
  try {
    for (let m = 0; m < 12; m++) {
      const name = new Intl.DateTimeFormat(lang, {
        month: "long",
        calendar: "gregory",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(2020, m, 1)));
      if (
        new RegExp(
          `(?<![\\p{L}\\p{M}])${escape(name)}(?![\\p{L}\\p{M}])`,
          "iu",
        ).test(text)
      )
        names.push(String(m + 1));
    }
  } catch {
    /* source language check will reject invalid locale */
  }
  return names;
}
export function protectedNames(text: string): string[] {
  // This deliberately does not pretend to be complete NER for uncased scripts.
  return [
    ...new Set([
      ...(text.match(
        /(?<![\p{L}\p{N}])[\p{Lu}]{2,}[\p{N}-]*(?![\p{L}\p{N}])/gu,
      ) || []),
      ...[...text.matchAll(/[“「『"]([^”」』"\n]{2,80})[”」』"]/gu)].map(
        (m) => m[1],
      ),
    ]),
  ];
}
export interface MeaningInput {
  source: string;
  output: string;
  backTranslation: string; // blind translation back into sourceLanguage, not always English
  sourceLanguage: string;
  targetLanguage: string;
  outputLanguage: LanguageResult;
  backLanguage: LanguageResult;
  protectedEntities?: string[]; // owner/context supplied names, regardless of script or casing
  protectedDates?: string[]; // author-provided date strings (back-translation must preserve them)
  embeddingSimilarity: number | null;
  judge: { score: number; reason: string } | null;
}
export function meaningGate(input: MeaningInput) {
  const fails: string[] = [];
  const { source, output, backTranslation: back } = input;
  const compare = (kind: string, a: string[], b: string[]) => {
    if (JSON.stringify([...a].sort()) !== JSON.stringify([...b].sort()))
      fails.push(kind);
  };
  if (
    !source.trim() ||
    !output.trim() ||
    !back.trim() ||
    /(.{8,}?)\1{3,}/u.test(output)
  )
    fails.push("empty-or-repeated");
  if (
    !input.outputLanguage.reliable ||
    !languageMatches(input.targetLanguage, input.outputLanguage.language)
  )
    fails.push("wrong-or-unknown-output-language");
  if (
    !input.backLanguage.reliable ||
    !languageMatches(input.sourceLanguage, input.backLanguage.language)
  )
    fails.push("wrong-or-unknown-back-language");
  compare(
    "numbers-changed-in-output",
    numericTokens(source),
    numericTokens(output),
  );
  compare(
    "numbers-changed-in-back-translation",
    numericTokens(source),
    numericTokens(back),
  );
  compare(
    "number-unit-changed-in-back-translation",
    numberUnitPairs(source),
    numberUnitPairs(back),
  );
  const urls = (t: string) => t.match(/https?:\/\/[^\s<>"')]+/giu) || [];
  compare("urls-changed-in-output", urls(source), urls(output));
  compare("urls-changed-in-back-translation", urls(source), urls(back));
  const codes = Intl.supportedValuesOf("currency");
  const currencyPattern = new RegExp(
    "\\p{Sc}|\\b(?:" + codes.join("|") + ")\\b|[%٪]",
    "gu",
  );
  const currency = (t: string) => t.match(currencyPattern) || [];
  compare("currency-changed-in-output", currency(source), currency(output));
  compare(
    "currency-changed-in-back-translation",
    currency(source),
    currency(back),
  );
  // Exact back-language names and date strings, including scripts without capitalisation.
  for (const entity of [
    ...new Set([...(input.protectedEntities || []), ...protectedNames(source)]),
  ])
    if (!back.normalize("NFC").includes(entity.normalize("NFC")))
      fails.push("entity-lost:" + entity);
  for (const date of input.protectedDates || [])
    if (!normaliseDigits(back).includes(normaliseDigits(date)))
      fails.push("date-lost:" + date);
  const dateTokens = (t: string) =>
    normaliseDigits(t).match(
      /\d{1,4}[-/年]\d{1,2}(?:[-/月]\d{1,4})?(?:日)?/g,
    ) || [];
  compare(
    "dates-changed-in-back-translation",
    dateTokens(source),
    dateTokens(back),
  );
  compare(
    "named-month-changed-in-output",
    namedMonths(source, input.sourceLanguage),
    namedMonths(output, input.targetLanguage),
  );
  compare(
    "named-month-changed-in-back-translation",
    namedMonths(source, input.sourceLanguage),
    namedMonths(back, input.sourceLanguage),
  );
  const srcNeg = negationCount(source, input.sourceLanguage),
    outNeg = negationCount(output, input.targetLanguage),
    backNeg = negationCount(back, input.sourceLanguage);
  if (srcNeg === null || outNeg === null || backNeg === null)
    fails.push("negation-language-unsupported");
  else {
    if (srcNeg !== backNeg) fails.push("negation-changed-in-back-translation");
    if (srcNeg > 0 !== outNeg > 0) fails.push("negation-changed-in-output");
  }
  if (
    input.embeddingSimilarity === null ||
    !Number.isFinite(input.embeddingSimilarity) ||
    input.embeddingSimilarity < languageConfig.minEmbeddingSimilarity
  )
    fails.push("embedding-unavailable-or-below-threshold");
  if (
    !input.judge ||
    !Number.isInteger(input.judge.score) ||
    input.judge.score < languageConfig.minJudgeScore ||
    input.judge.score > 5
  )
    fails.push("judge-unavailable-or-rejected");
  return {
    pass: fails.length === 0,
    hardFails: fails,
    checked: {
      numbers: numericTokens(source),
      numberUnits: numberUnitPairs(source),
      negations: srcNeg,
      entities: [
        ...new Set([
          ...(input.protectedEntities || []),
          ...protectedNames(source),
        ]),
      ],
      dates: input.protectedDates || [],
      embeddingSimilarity: input.embeddingSimilarity,
    },
    scope:
      "Automatic lexical + embedding + back-translation checks; not bilingual human verification",
  };
}
