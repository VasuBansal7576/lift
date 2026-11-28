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
}
export function preferences(raw: unknown): Preferences {
  const r =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result: Preferences = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Preferences)[]) {
    const value = r[key];
    if (key === "contrast") {
      if (value === "original" || value === "high" || value === "soft")
        result.contrast = value;
    } else if (typeof value === "boolean") result[key] = value;
  }
  return result;
}
export function sessionTraits(p: Preferences) {
  return Object.entries(p)
    .filter(([k]) => !["enabled", "shareSessionTraits"].includes(k))
    .map(([k, v]) => ({
      trait_key: "lift_passport_" + k,
      trait_value: v,
      transient: true,
    }));
}
