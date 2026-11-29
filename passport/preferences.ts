import { languageTrait } from "../runtime/language.js";
export const defaults = Object.freeze({
  enabled: true,
  reducedMotion: false,
  largerText: false,
  largerTargets: false,
  contrast: "original",
  plainLanguage: false,
  readingSupport: false,
  focusBoost: false,
  shareSessionTraits: false,
  preferredLanguage: "",
});
export interface Preferences {
  enabled: boolean;
  reducedMotion: boolean;
  largerText: boolean;
  largerTargets: boolean;
  contrast: "original" | "high" | "soft";
  plainLanguage: boolean;
  readingSupport: boolean;
  focusBoost: boolean;
  shareSessionTraits: boolean;
  preferredLanguage: string;
}
export function preferences(raw: unknown): Preferences {
  const r =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result: Preferences = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Preferences)[]) {
    const value = r[key];
    if (key === "preferredLanguage") {
      if (typeof value === "string" && (value === "" || languageTrait(value, []).length)) result.preferredLanguage = value;
    } else if (key === "contrast") {
      if (value === "original" || value === "high" || value === "soft")
        result.contrast = value;
    } else if (typeof value === "boolean") result[key] = value;
  }
  return result;
}
export function sessionTraits(p: Preferences, languages?: readonly string[]) {
  return [...Object.entries(p)
    .filter(([k]) => !["enabled", "shareSessionTraits", "preferredLanguage"].includes(k))
    .map(([k, v]) => ({
      trait_key: "lift_passport_" + k,
      trait_value: v,
      transient: true,
    })), ...languageTrait(p.preferredLanguage, languages ? [...languages] : undefined)];
}
