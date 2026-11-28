/** Local vocabulary substitutions, never an AI/comprehension claim. Preserve source qualifiers. */
export function readingAid(text: string): string {
  const words: Record<string, string> = {
    purchase: "buy",
    commence: "start",
    assistance: "help",
    utilise: "use",
    utilize: "use",
    approximately: "about",
    "prior to": "before",
    "subsequent to": "after",
    "in order to": "to",
  };
  return text.replace(
    /\b(purchase|commence|assistance|utilise|utilize|approximately|prior to|subsequent to|in order to)\b/gi,
    (word) => {
      const simple = words[word.toLowerCase()];
      return /^[A-Z]/.test(word)
        ? simple[0].toUpperCase() + simple.slice(1)
        : simple;
    },
  );
}
