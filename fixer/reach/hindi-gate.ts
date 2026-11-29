// Deterministic meaning-preservation checks for AI-simplified Hindi.
// These are lexical tripwires, not a proof of meaning. Any hard failure blocks the
// Hindi variant (fail closed). Pure functions only: no network, no model calls.

export type HardFail =
  | "number-lost"
  | "negation-lost"
  | "negation-missing-in-hindi"
  | "entity-lost"
  | "instruction-lost"
  | "date-lost"
  | "currency-lost"
  | "hindi-empty-or-broken"
  | "hindi-too-short"
  | "repetition";

export interface GateInput {
  source: string; // English source passage (the ground truth)
  backEn: string; // English back-translation of the Hindi output (made by a different call/model)
  hi: string; // Hindi simplified output under test
}

export interface GateResult {
  pass: boolean;
  hardFails: { kind: HardFail; detail: string }[];
  checked: {
    numbers: string[];
    negations: number;
    entities: string[];
    instructions: string[];
    months: string[];
  };
}

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7",
  eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", fifteen: "15",
  twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60",
  seventy: "70", eighty: "80", ninety: "90", hundred: "100",
};

const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

// Negation surface forms in English. "non-x" counts as a negation.
const EN_NEGATION =
  /\b(not|no|never|cannot|can't|won't|don't|doesn't|didn't|isn't|aren't|wasn't|weren't|shouldn't|mustn't|without|none|nor|neither)\b|\bnon-[a-z]+/gi;

// Hindi negation tokens (whole tokens only, so "न" inside other words is ignored).
const HI_NEGATION_TOKENS = new Set(["नहीं", "नही", "न", "मत", "बिना"]);

// Instruction verbs and the English back-translation forms that count as keeping them.
// Keep this list explicit and short; unknown instruction verbs are not checked.
const INSTRUCTION_SYNONYMS: Record<string, string[]> = {
  must: ["must", "need", "needs", "required", "have to", "has to", "mandatory", "necessary"],
  should: ["should", "must", "need", "recommended", "advised"],
  submit: ["submit", "send", "give", "provide", "hand", "upload", "share"],
  apply: ["apply", "request", "register", "file"],
  pay: ["pay", "deposit", "transfer", "settle"],
  click: ["click", "press", "tap", "select", "choose"],
  call: ["call", "phone", "dial", "contact", "reach"],
  visit: ["visit", "go", "attend", "walk"],
  keep: ["keep", "retain", "maintain", "preserve", "hold", "store"],
  return: ["return", "send back", "give back", "refund", "exchange"],
  cancel: ["cancel", "revoke", "withdraw", "stop"],
  send: ["send", "submit", "mail", "post", "share", "transfer", "deliver"],
  upload: ["upload", "attach", "submit", "add"],
  verify: ["verify", "check", "confirm", "validate", "authenticate"],
  enter: ["enter", "input", "fill", "type", "provide"],
  register: ["register", "enrol", "enroll", "sign up", "sign-up"],
  contact: ["contact", "call", "reach", "email", "write"],
  provide: ["provide", "give", "supply", "submit", "share"],
  report: ["report", "inform", "notify", "complain"],
  download: ["download", "get", "fetch", "save"],
  install: ["install", "set up", "setup"],
  choose: ["choose", "select", "pick"],
  check: ["check", "verify", "confirm", "review", "inspect"],
  ensure: ["ensure", "make sure", "confirm"],
  fill: ["fill", "complete", "enter"],
  sign: ["sign", "signature", "signed"],
  wait: ["wait", "hold on"],
  bring: ["bring", "carry", "take", "provide", "keep"],
};

// Capitalised words that are not named entities.
const NOT_ENTITY = new Set([
  "The", "This", "That", "These", "Those", "If", "In", "On", "At", "For", "From", "To",
  "Of", "By", "With", "Please", "Once", "When", "After", "Before", "Any", "All", "Each",
  "Only", "Also", "And", "Or", "But", "Note", "Some", "Such", "Your", "You", "We", "Our",
  "It", "Its", "They", "Their", "A", "An", "Is", "Are", "Was", "Be", "As", "Non", "Not",
  "No", "Yes", "Here", "There", "Do", "Can", "May", "Must", "Should", "Will", "Would",
  "Shall", "Form", "Section", "Part", "Rule", "Rs", "Lakh", "Crore", "Day", "Days",
  "Year", "Years", "Hindi", "English",
]);

const CURRENCY_SOURCE = /₹|\bRs\.?\b|\bINR\b|\brupees?\b|\$|\bUSD\b|%|\bper ?cent\b|\bpercent\b/i;
const CURRENCY_BACK = /₹|\brs\.?\b|\binr\b|\brupees?\b|\$|\busd\b|%|per ?cent|percent/i;
const CURRENCY_HI = /₹|रुपये|रुपए|रुपया|रु\.?|लाख|करोड़|%|प्रतिशत/;

export function normaliseDigits(s: string): string {
  return s.replace(/[०-९]/g, (d) =>
    String(d.charCodeAt(0) - 0x0966),
  );
}

// Extract numeric tokens (digits or number words) as normalised strings, commas removed.
export function numbersIn(text: string): string[] {
  const t = normaliseDigits(text);
  const out: string[] = [];
  for (const m of t.matchAll(/\d+(?:[.,]\d+)*/g))
    out.push(m[0].replace(/,/g, ""));
  for (const w of t.toLowerCase().match(/\b[a-z]+\b/g) || [])
    if (NUMBER_WORDS[w]) out.push(NUMBER_WORDS[w]);
  return [...new Set(out)];
}

function hasNumber(text: string, n: string): boolean {
  const t = normaliseDigits(text).replace(/(\d),(?=\d)/g, "$1");
  if (t.includes(n)) return true;
  const lower = t.toLowerCase();
  return Object.entries(NUMBER_WORDS).some(
    ([w, v]) => v === n && new RegExp(`\\b${w}\\b`).test(lower),
  );
}

// A mid-sentence capitalised "Not"/"No" followed by a capitalised word is a title or term of art
// ("Not Ordinarily Resident"), not a negation, so it is not counted.
const TERM_OF_ART = /(?<=[a-z,(]\s)(Not|No)(?=\s+[A-Z])/g;
export function countEnglishNegations(text: string): number {
  return (text.replace(TERM_OF_ART, "").match(EN_NEGATION) || []).length;
}

export function countHindiNegations(text: string): number {
  return text
    .split(/[\s।,.;:!?()"'“”]+/u)
    .filter((tok) => HI_NEGATION_TOKENS.has(tok)).length;
}

// Named entities and acronyms in the source. Conservative on purpose, to avoid flagging
// ordinary capitalised nouns: an entity is either
// - an acronym (UIDAI, ITR-4), or
// - a capitalised word that recurs capitalised in the passage (a name the text repeats).
// A single capitalised common noun ("Nature of Payments") is not treated as a name.
export function entitiesIn(source: string): string[] {
  const sentences = source.split(/(?<=[.!?])\s+/);
  const perSentence = sentences.map(
    (s) => s.match(/[A-Za-z][A-Za-z0-9'\-&]*|\d+[A-Za-z]+/g) || [],
  );
  const capCount = new Map<string, number>();
  for (const words of perSentence)
    for (const w of words)
      if (/^[A-Z][a-z]/.test(w)) capCount.set(w, (capCount.get(w) || 0) + 1);
  const out = new Set<string>();
  for (const words of perSentence) {
    for (const w of words) {
      if (NOT_ENTITY.has(w)) continue;
      if (MONTHS.some((m) => w.toLowerCase().startsWith(m) && w.length <= 9)) continue;
      const acronym = /^[A-Z]{2,}[0-9-]*$/.test(w) || /^[A-Z]{2,}-\d+$/.test(w);
      if (acronym && w.length >= 2) {
        out.add(w);
        continue;
      }
      if (/^[A-Z][a-z]/.test(w) && (capCount.get(w) || 0) >= 2) out.add(w);
    }
  }
  return [...out];
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWord(text: string, word: string): boolean {
  return new RegExp(`(^|[^A-Za-z0-9])${escapeRe(word)}($|[^A-Za-z0-9])`, "i").test(text);
}

// Whole month names and standard abbreviations only ("Declare" must not match "Dec").
const MONTH_RE =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\.?(?![a-z])/g;
function monthsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.match(MONTH_RE) || []) out.add(m.slice(0, 3).toLowerCase());
  return [...out];
}

export function gate({ source, backEn, hi }: GateInput): GateResult {
  const hardFails: GateResult["hardFails"] = [];
  const fail = (kind: HardFail, detail: string) => hardFails.push({ kind, detail });

  // Hindi output must be usable Hindi at all (fail closed on empties/garbage).
  const hiLetters = (hi.match(/\p{L}/gu) || []).length;
  const hiDevanagari = (hi.match(/[ऀ-ॿ]/g) || []).length;
  if (!hi.trim() || hiLetters === 0 || hiDevanagari / Math.max(1, hiLetters) < 0.5)
    fail("hindi-empty-or-broken", "output is empty or not mostly Devanagari");
  if (/(.{8,}?)\1{3,}/u.test(hi)) fail("repetition", "output repeats a phrase");
  const srcLen = source.replace(/\s+/g, "").length;
  if (hi.replace(/\s+/g, "").length < srcLen * 0.25)
    fail("hindi-too-short", "Hindi is under 25% of the source length; content may be dropped");

  // (b1) numbers: every source number must appear in the back-translation AND in the Hindi.
  const numbers = numbersIn(source);
  for (const n of numbers) {
    if (!hasNumber(backEn, n)) fail("number-lost", `number ${n} missing from back-translation`);
    if (!hasNumber(hi, n)) fail("number-lost", `number ${n} missing from Hindi`);
  }

  // (b2) negations: never drop a negation. Back-translation must keep at least as many;
  // the Hindi must contain at least one whenever the source has one.
  const srcNeg = countEnglishNegations(source);
  const backNeg = countEnglishNegations(backEn);
  if (backNeg < srcNeg)
    fail("negation-lost", `source has ${srcNeg} negation(s); back-translation has ${backNeg}`);
  if (srcNeg > 0 && countHindiNegations(hi) === 0)
    fail("negation-missing-in-hindi", "source negation has no Hindi negation token");

  // (b3) named entities / acronyms must survive in the back-translation.
  const entities = entitiesIn(source);
  for (const e of entities)
    if (!containsWord(backEn, e))
      fail("entity-lost", `entity "${e}" missing from back-translation`);

  // (b4) dates: months named in the source must be named in the back-translation.
  const months = monthsIn(source);
  const backMonths = monthsIn(backEn);
  for (const m of months)
    if (!backMonths.includes(m)) fail("date-lost", `month "${m}" missing from back-translation`);

  // (b5) prices/percentages: currency or unit must survive.
  if (CURRENCY_SOURCE.test(source)) {
    if (!CURRENCY_BACK.test(backEn)) fail("currency-lost", "currency or percent unit missing from back-translation");
    if (!CURRENCY_HI.test(hi)) fail("currency-lost", "currency or percent unit missing from Hindi");
  }

  // (b6) instruction verbs: each source instruction must have a synonym in the back-translation.
  const lowerSource = source.toLowerCase();
  const lowerBack = backEn.toLowerCase();
  const instructions: string[] = [];
  for (const [verb, synonyms] of Object.entries(INSTRUCTION_SYNONYMS)) {
    const inSource = new RegExp(`\\b${verb}(s|ed|ing)?\\b`).test(lowerSource);
    if (!inSource) continue;
    instructions.push(verb);
    const kept = synonyms.some((s) =>
      new RegExp(`\\b${escapeRe(s)}`).test(lowerBack),
    );
    if (!kept) fail("instruction-lost", `instruction "${verb}" not kept in back-translation`);
  }

  return {
    pass: hardFails.length === 0,
    hardFails,
    checked: {
      numbers,
      negations: srcNeg,
      entities,
      instructions,
      months,
    },
  };
}
