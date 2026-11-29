import { francAll } from "franc-all";
import { iso6393To1 } from "iso-639-3";
import languageConfig from "./config.json" with { type: "json" };
import type { ElementEvidence, ScanSnapshot } from "../types.ts";
export { languageConfig };
export function configureLanguages(custom: Record<string, unknown>) {
  for (const [key, value] of Object.entries(custom)) {
    if (
      !Object.hasOwn(languageConfig, key) ||
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value <= 0
    )
      throw Error("Invalid language tunable: " + key);
    if (
      (/Letters$/.test(key) && (!Number.isInteger(value) || value > 2000)) ||
      (key === "minJudgeScore" && (!Number.isInteger(value) || value > 5)) ||
      (key === "glotlidTimeoutMs" && value > 60000)
    )
      throw Error("Language tunable outside bounds: " + key);
    if (/Probability|Margin|Similarity/.test(key) && value > 1)
      throw Error("Language score tunable must be <= 1");
    (languageConfig as unknown as Record<string, number>)[key] = value;
  }
}
export interface LanguageResult {
  language: string | null;
  candidate: string | null;
  reliable: boolean;
  provider: "glotlid-v4-small" | "cld3" | "franc-all";
  score: number;
  margin: number;
  scripts: string[];
  reason?: string;
}
export function languageCode(raw?: string | null): string | null {
  try {
    if (!raw || /^(?:und|zxx|mul|unknown)(?:[-_]|$)/i.test(raw)) return null;
    const code = raw.replace(/_/g, "-");
    const parts = code.split("-");
    parts[0] = iso6393To1[parts[0] as keyof typeof iso6393To1] || parts[0];
    // GlotLID's Mandarin label is the Chinese macrolanguage for HTML/voice purposes.
    if (parts[0] === "cmn") parts[0] = "zh";
    if (parts[0] === "arb") parts[0] = "ar";
    return Intl.getCanonicalLocales(parts.join("-"))[0] || null;
  } catch {
    return null;
  }
}
export const baseLanguage = (raw?: string | null) =>
  languageCode(raw)?.split("-")[0] || null;
/** Regions do not identify prose. An explicit declared writing system still must match. */
export function languageMatches(
  declared: string | null | undefined,
  identified: string | null | undefined,
): boolean {
  const target = languageCode(declared),
    actual = languageCode(identified);
  if (!target || !actual || baseLanguage(target) !== baseLanguage(actual))
    return false;
  try {
    const wanted = new Intl.Locale(target).script;
    return !wanted || wanted === new Intl.Locale(actual).maximize().script;
  } catch {
    return false;
  }
}
const scriptNames = [
  "Latin",
  "Devanagari",
  "Bengali",
  "Tamil",
  "Telugu",
  "Kannada",
  "Malayalam",
  "Gujarati",
  "Gurmukhi",
  "Arabic",
  "Cyrillic",
  "Han",
  "Hiragana",
  "Katakana",
  "Hangul",
  "Hebrew",
  "Thai",
  "Greek",
  "Oriya",
  "Sinhala",
  "Myanmar",
  "Lao",
  "Khmer",
  "Ethiopic",
  "Armenian",
  "Georgian",
  "Tibetan",
  "Thaana",
  "Syriac",
  "Mongolian",
];
export function scriptsIn(text: string) {
  return scriptNames.filter(
    (s) => (text.match(new RegExp(`\\p{Script=${s}}`, "gu")) || []).length >= 3,
  );
}
const letters = (text: string) => (text.match(/\p{L}/gu) || []).length;
export function identifyLanguage(
  text: string,
  minLetters = languageConfig.minDocumentLetters,
): LanguageResult {
  const ranked = francAll(text.slice(0, 20000), { minLength: minLetters });
  const candidate = languageCode(ranked[0]?.[0]);
  const margin = (ranked[0]?.[1] || 0) - (ranked[1]?.[1] || 0);
  const reliable =
    !!candidate &&
    letters(text) >= Math.max(minLetters, languageConfig.minBlockLetters) &&
    margin >= languageConfig.francMargin;
  return {
    language: reliable ? candidate : null,
    candidate,
    reliable,
    provider: "franc-all",
    score: ranked[0]?.[1] || 0,
    margin,
    scripts: scriptsIn(text),
    reason: reliable
      ? undefined
      : "Short or ambiguous sample; owner review required",
  };
}
/** Author-readable UI strings count as evidence; filenames and model output do not. */
export function ownLanguageText(e: ElementEvidence): string {
  return [
    ...new Set(
      [
        e.text,
        e.title,
        e.placeholder,
        e.alt,
        e.purposeText,
        e.figcaption,
      ].filter(Boolean),
    ),
  ].join("\n");
}
export function documentLanguageText(
  scan: Pick<ScanSnapshot, "elements" | "documentText"> & {
    title?: string;
    languageSample?: string;
  },
): string {
  const body =
    scan.languageSample ??
    scan.documentText ??
    [...new Set(scan.elements.map((e) => e.text))].join("\n");
  if (letters(body) >= languageConfig.minDocumentLetters) return body;
  return [
    ...new Set(
      [
        body,
        scan.title || "",
        ...scan.elements.flatMap((e) => [e.title, e.placeholder, e.alt || ""]),
      ].filter(Boolean),
    ),
  ]
    .join("\n")
    .slice(0, 20000);
}
export function compatibleScript(
  text: string,
  language: string | null,
): boolean {
  if (!text.trim()) return true;
  try {
    const script = new Intl.Locale(language || "und").maximize().script;
    if (!script) return false;
    // Shared punctuation/numbers do not establish a writing system.
    const scripts = (
      {
        Jpan: ["Han", "Hiragana", "Katakana"],
        Kore: ["Hangul", "Han"],
        Hans: ["Han"],
        Hant: ["Han"],
      } as Record<string, string[]>
    )[script] || [script];
    const pattern = new RegExp(
      scripts.map((s) => `\\p{Script=${s}}`).join("|") +
        "|\\p{Script=Common}|\\p{Script=Inherited}",
      "u",
    );
    return [...text.matchAll(/\p{L}/gu)].every((m) => pattern.test(m[0]));
  } catch {
    return false;
  }
}
export function elementLanguage(
  e: ElementEvidence,
  scan: Pick<ScanSnapshot, "lang" | "language">,
): string | null {
  if (e.language?.reliable) return e.language.language;
  if (
    e.lang &&
    e.langIsDocument !== true &&
    (e.langIsDocument === false || e.lang !== scan.lang)
  )
    return languageCode(e.lang);
  return scan.language?.language || languageCode(scan.lang);
}
/** Uncertain generated text is never accepted merely because it shares a script. */
export function repairLanguageMatches(
  text: string,
  target: string | null,
  result: LanguageResult,
  copied = false,
): boolean {
  if (!text.trim()) return true; // proven decorative alternatives have no spoken language
  if (!target) return false;
  // These short action words have a known language even when too short for statistical ID.
  const englishActions = [
    "search",
    "menu",
    "cart",
    "close",
    "next",
    "previous",
    "download",
    "user",
    "home",
    "play",
    "pause",
    "expand",
    "collapse",
    "continue",
    "email address",
    "phone number",
    "first name",
    "last name",
    "full name",
    "open account",
    "show basket",
    "shipping policy",
    "sign up",
    "log in",
    "buy now",
  ];
  if (
    baseLanguage(target) === "en" &&
    englishActions.includes(text.trim().toLowerCase())
  )
    return true;
  if (
    !result.reliable &&
    baseLanguage(target) !== "en" &&
    englishActions.includes(text.trim().toLowerCase())
  )
    return false;
  if (result.reliable) return languageMatches(target, result.language);
  // Literal author text may be short. Require the same script and no confident contradiction.
  if (!copied) return false;
  const targetScripts: Record<string, string[]> = {
    hi: ["Devanagari"],
    mr: ["Devanagari"],
    bn: ["Bengali"],
    ta: ["Tamil"],
    te: ["Telugu"],
    kn: ["Kannada"],
    ml: ["Malayalam"],
    gu: ["Gujarati"],
    pa: ["Gurmukhi"],
    ar: ["Arabic"],
    ur: ["Arabic"],
    ja: ["Han", "Hiragana", "Katakana"],
    zh: ["Han"],
    ru: ["Cyrillic"],
  };
  const scripts = targetScripts[baseLanguage(target)!];
  if (scripts)
    return scripts.some((s) => new RegExp(`\\p{Script=${s}}`, "u").test(text));
  if (baseLanguage(result.candidate) === baseLanguage(target)) return true;
  try {
    const script = new Intl.Locale(target).maximize().script;
    return !!script && new RegExp(`\\p{Script=${script}}`, "u").test(text);
  } catch {
    return false;
  }
}
