/** Coarse, transient language only. Locale/region, full preference lists and text stay local. */
export function preferredLanguage(explicit = "", languages = globalThis.navigator?.languages || []) {
  for (const raw of [explicit, ...languages]) {
    if (typeof raw !== "string" || raw.length > 40 || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(raw)) continue;
    try {
      const language = new Intl.Locale(raw).language;
      if (/^[a-z]{2,3}$/.test(language) && !["und", "zxx", "mul"].includes(language)) return language;
    } catch { /* invalid preference; try the next user language */ }
  }
  return null;
}
export function languageTrait(explicit = "", languages = globalThis.navigator?.languages || []) {
  const lang = preferredLanguage(explicit, languages);
  return lang ? [{ trait_key: "lift_lang", trait_value: lang, transient: true }] : [];
}
