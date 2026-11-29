const languageTag = (value) => {
  if (typeof value !== "string" || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value)) return false;
  try { return !!Intl.getCanonicalLocales(value)[0] && !/^(und|zxx|mul)(-|$)/.test(value); } catch { return false; }
};
/** A reach payload is content-addressed to its audited scope and complete variant set.
 * This is integrity, not an owner approval signature: KV write access is trusted. */
export async function reachDigest(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export async function validateReach(value) {
  try {
    if (
      !value ||
      value.version !== 1 ||
      !Array.isArray(value.blocks) ||
      value.blocks.length > 10 ||
      !Array.isArray(value.captions) ||
      value.captions.length > 4
    )
      return false;
    if (typeof value.origin !== "string" || !/^https?:\/\//.test(value.origin))
      return false;
    if (typeof value.pathname !== "string" || typeof value.search !== "string")
      return false;
    if (!value.blocks.length && !value.captions.length) return false;
    for (const b of value.blocks) {
      if (b.languages && (!Object.keys(b.variants || {}).every(k => languageTag(b.languages[k])) || Object.keys(b.languages).some(k => !["easy", "hi"].includes(k)) || (b.languages.hi && b.languages.hi !== "hi"))) return false;
      if (
        typeof b.selector !== "string" ||
        b.selector.length > 1500 ||
        typeof b.original !== "string" ||
        !b.original ||
        b.original.length > 6000
      )
        return false;
      if (
        !b.variants ||
        !Object.keys(b.variants).length ||
        !Object.entries(b.variants).every(
          ([k, v]) =>
            ["easy", "hi"].includes(k) &&
            typeof v === "string" &&
            v.trim() &&
            v.length <= 6000,
        )
      )
        return false;
    }
    for (const c of value.captions) {
      if (
        typeof c.source !== "string" ||
        !/^https?:/.test(c.source) ||
        !languageTag(c.lang) ||
        typeof c.vtt !== "string" ||
        !c.vtt.startsWith("WEBVTT\n") ||
        c.vtt.length > 200000 ||
        /<|-->/g.test(
          c.vtt.replace(
            /\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}/g,
            "",
          ),
        )
      )
        return false;
    }
    const { gate, ...content } = value;
    if (value.blocks.some((b) => b.variants.hi || b.languages?.easy?.split("-")[0] === "hi") && gate?.hindiReviewed !== true)
      return false;
    const variants = [
      "original",
      ...new Set(value.blocks.flatMap((b) => Object.keys(b.variants))),
    ].sort();
    return (
      gate?.newViolations === 0 &&
      gate?.passed === true &&
      JSON.stringify(gate.variants) === JSON.stringify(variants) &&
      gate.digest === (await reachDigest(content))
    );
  } catch {
    return false;
  }
}
