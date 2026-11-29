import { describe, it, expect } from "vitest";
import {
  gate,
  entitiesIn,
  numbersIn,
  countEnglishNegations,
  countHindiNegations,
} from "../../fixer/reach/hindi-gate.ts";
import { parseJsonObject, schemas, SchemaError } from "../../fixer/reach/hindi-llm.ts";

const kinds = (r: ReturnType<typeof gate>) => r.hardFails.map((h) => h.kind);

describe("Hindi meaning gate: negations", () => {
  it("fails when the back-translation drops the negation", () => {
    const r = gate({
      source: "Returns are not accepted after 10 days.",
      backEn: "Returns are accepted within 10 days.",
      hi: "10 दिन के बाद रिटर्न स्वीकार नहीं होंगे।",
    });
    expect(r.pass).toBe(false);
    expect(kinds(r)).toContain("negation-lost");
  });

  it("fails when the Hindi has no negation token for a negated source", () => {
    const r = gate({
      source: "Returns are not accepted after 10 days.",
      backEn: "Returns are not accepted after 10 days.",
      hi: "10 दिन के बाद रिटर्न स्वीकार होंगे।",
    });
    expect(kinds(r)).toContain("negation-missing-in-hindi");
  });

  it("does not count a capitalised term of art such as Not Ordinarily Resident", () => {
    expect(countEnglishNegations("a Resident (other than Not Ordinarily Resident) individual")).toBe(0);
    expect(countEnglishNegations("No deduction shall be allowed.")).toBe(1);
  });

  it("counts non- prefixes and contractions as negations", () => {
    expect(countEnglishNegations("This is non-refundable and can't be changed.")).toBe(2);
    expect(countEnglishNegations("Returns are accepted.")).toBe(0);
  });

  it("counts whole Hindi negation tokens only, not substrings", () => {
    expect(countHindiNegations("यह नहीं है।")).toBe(1);
    expect(countHindiNegations("मत करें और नहीं भेजें।")).toBe(2);
    // "न" inside a longer word must not count
    expect(countHindiNegations("नमक और नल")).toBe(0);
  });

  it("passes when every negation is kept", () => {
    const r = gate({
      source: "The product cannot be returned after 7 days.",
      backEn: "The product cannot be returned after 7 days.",
      hi: "7 दिन के बाद उत्पाद वापस नहीं किया जा सकता।",
    });
    expect(kinds(r)).not.toContain("negation-lost");
    expect(kinds(r)).not.toContain("negation-missing-in-hindi");
  });
});

describe("Hindi meaning gate: numbers and dates", () => {
  it("fails when a number is lost in the back-translation", () => {
    const r = gate({
      source: "Start your return within 30 days of receipt.",
      backEn: "Start your return within 10 days of receipt.",
      hi: "प्राप्ति के 30 दिनों के भीतर वापसी शुरू करें।",
    });
    expect(kinds(r)).toContain("number-lost");
  });

  it("fails when a number is missing from the Hindi", () => {
    const r = gate({
      source: "Start your return within 30 days of receipt.",
      backEn: "Start your return within 30 days of receipt.",
      hi: "प्राप्ति के भीतर वापसी शुरू करें।",
    });
    expect(kinds(r)).toContain("number-lost");
  });

  it("treats Devanagari digits as the same number", () => {
    const r = gate({
      source: "Start your return within 30 days.",
      backEn: "Start your return within 30 days.",
      hi: "३० दिनों के भीतर वापसी शुरू करें।",
    });
    expect(kinds(r)).not.toContain("number-lost");
  });

  it("extracts digits with commas and number words", () => {
    expect(numbersIn("Loss up to Rs.2,00,000 in 8 years, not two.")).toEqual(
      expect.arrayContaining(["200000", "8", "2"]),
    );
  });

  it("fails when a month named in the source is missing from the back-translation", () => {
    const r = gate({
      source: "The offer ends on 31 December 2026.",
      backEn: "The offer ends on 31 2026.",
      hi: "यह ऑफर 31 दिसंबर 2026 को समाप्त होता है।",
    });
    expect(kinds(r)).toContain("date-lost");
  });

  it("does not read 'Declare' as the month December", () => {
    const r = gate({
      source: "Declare all income to the department.",
      backEn: "Declare all income to the department.",
      hi: "विभाग को सारी आय घोषित करें।",
    });
    expect(kinds(r)).not.toContain("date-lost");
  });

  it("fails when a price loses its currency or unit", () => {
    const r = gate({
      source: "Pay ₹50 lakh before the deadline.",
      backEn: "Pay 50 before the deadline.",
      hi: "समय सीमा से पहले 50 लाख जमा करें।",
    });
    expect(kinds(r)).toContain("currency-lost");
  });
});

describe("Hindi meaning gate: named entities and instructions", () => {
  it("finds acronyms and recurring names, but not ordinary sentence-initial words", () => {
    const ents = entitiesIn(
      "UIDAI issues the Aadhaar card. Returns are free. Flipkart reserves the right to cancel. Flipkart may also charge fees. Aadhaar updates are free.",
    );
    expect(ents).toEqual(expect.arrayContaining(["UIDAI", "Aadhaar", "Flipkart"]));
    expect(ents).not.toContain("Returns");
    expect(ents).not.toContain("The");
  });

  it("does not treat a single capitalised common noun as a name", () => {
    expect(entitiesIn("Pay the tax. Nature of Payments is listed on the form.")).not.toContain("Nature");
  });

  it("fails when a named entity is lost in the back-translation", () => {
    const r = gate({
      source: "UIDAI issues the Aadhaar card.",
      backEn: "The authority issues the card.",
      hi: "प्राधिकरण आधार कार्ड जारी करता है।",
    });
    expect(kinds(r)).toContain("entity-lost");
  });

  it("fails when an instruction verb is lost", () => {
    const r = gate({
      source: "Please submit the form within 7 days.",
      backEn: "The form is due within 7 days.",
      hi: "7 दिनों के भीतर फॉर्म दें।",
    });
    expect(kinds(r)).toContain("instruction-lost");
  });

  it("accepts a listed synonym for an instruction verb", () => {
    const r = gate({
      source: "Please keep the product intact.",
      backEn: "Please retain the product in its original state.",
      hi: "कृपया उत्पाद को सही स्थिति में रखें।",
    });
    expect(kinds(r)).not.toContain("instruction-lost");
  });
});

describe("Hindi meaning gate: fail-closed output checks and a clean pass", () => {
  it("fails empty or non-Hindi output", () => {
    const r = gate({ source: "Pay the fee.", backEn: "Pay the fee.", hi: "abc def ghi" });
    expect(kinds(r)).toContain("hindi-empty-or-broken");
  });

  it("fails output that repeats a phrase until truncation", () => {
    const r = gate({
      source: "Pay the fee.",
      backEn: "Pay the fee.",
      hi: "वास्तविक वास्तविक वास्तविक वास्तविक वास्तविक",
    });
    expect(kinds(r)).toContain("repetition");
  });

  it("fails when the Hindi is much shorter than the source", () => {
    const source =
      "Refunds are issued only when the item is unused, in original packaging, with all accessories, and the request is raised within 10 days of delivery. Pickup charges may apply in some cases.";
    const r = gate({ source, backEn: "Refunds are issued.", hi: "रिफंड।" });
    expect(kinds(r)).toContain("hindi-too-short");
  });

  it("passes a faithful triple with numbers, negation, entity and instruction kept", () => {
    const source =
      "UIDAI does not charge a fee for updating demographic details. Submit your request within 10 days.";
    const r = gate({
      source,
      backEn: "UIDAI does not charge a fee for updating demographic details. Submit your request within 10 days.",
      hi: "UIDAI demographic विवरण अपडेट करने का कोई शुल्क नहीं लेता। 10 दिनों के भीतर अपना अनुरोध जमा करें।",
    });
    expect(r.hardFails).toEqual([]);
    expect(r.pass).toBe(true);
  });
});

describe("Hindi LLM output validation", () => {
  it("accepts JSON wrapped in a code fence and rejects non-JSON", () => {
    expect(schemas.simplify(parseJsonObject('```json\n{"hi":"नमस्ते"}\n```'))).toBe("नमस्ते");
    expect(() => parseJsonObject("not json")).toThrow(SchemaError);
  });

  it("takes the final JSON object when a thinking model writes prose first", () => {
    const text = 'Source has {braces} in notes. Draft: {"hi": "पहला"}\n\nFinal answer:\n{"hi": "अंतिम"}';
    expect(schemas.simplify(parseJsonObject(text))).toBe("अंतिम");
  });

  it("rejects a judge score outside 1-5 and a non-integer score", () => {
    expect(() => schemas.judge({ score: 6, reason: "x" })).toThrow(SchemaError);
    expect(() => schemas.judge({ score: 4.5, reason: "x" })).toThrow(SchemaError);
    expect(schemas.judge({ score: 4, reason: "ok" })).toEqual({ score: 4, reason: "ok" });
  });
});
