import { identifyLanguages } from "../languages/id.ts";
import { labseSimilarities } from "../languages/embeddings.ts";
import { meaningGate } from "../languages/meaning-gate.ts";
// Per-passage Hindi pipeline with the meaning gate.
//   1. simplify: English source -> plain Hindi               (role: simplify)
//   2. back-translate: Hindi -> English, blind to the source  (role: backTranslate)
//   3. deterministic gate: numbers, dates, currency, entities, negations, instructions
//   4. LLM judge: meaning equivalence 1-5 with a short reason  (role: judge)
//   5. audit (measurement only): an independent model lists what the Hindi lost (role: audit)
// Serving rule (fail closed): Hindi is served only if the deterministic gate passes AND the
// judge score >= minJudgeScore. The audit does not gate serving; it measures leaks past the gate.
import { gate, type GateResult } from "./hindi-gate.ts";
import {
  callRole,
  QuotaError,
  schemas,
  type CallResult,
  type HindiConfig,
} from "./hindi-llm.ts";

export interface Passage {
  id: string;
  category: string;
  sourceUrl: string;
  text: string;
}

export interface PassageResult {
  id: string;
  category: string;
  sourceUrl: string;
  source: string;
  hi: string | null;
  backEn: string | null;
  gate: GateResult | null;
  judge: { score: number; reason: string } | null;
  audit: { missing: string[] } | null;
  multilingualGate?: ReturnType<typeof meaningGate>;
  gatePass: boolean; // serve Hindi for this passage?
  leak: boolean; // gate passed but the independent audit found a lost item
  unevaluated: string | null; // quota/exhaustion: counted as not passed
  models: Partial<Record<"simplify" | "backTranslate" | "judge" | "audit", string>>;
  cached: Partial<Record<"simplify" | "backTranslate" | "judge" | "audit", boolean>>;
}

export const prompts = {
  simplify: (source: string) =>
    `Rewrite the English passage below as simple, plain Hindi in Devanagari, for an easy-read reader.
Rules:
- Keep EVERY number, date, amount, percentage, name and acronym. Write digits as 0-9.
- Keep EVERY negation. "not", "no", "cannot", "never", "without", "non-" must become नहीं (or an equivalent negation). Never turn a negative into a positive.
- Keep every instruction or obligation (must, should, submit, keep, return, call, etc.) with the same meaning.
- Keep conditions, time limits and exceptions. Do not drop any sentence's condition.
- Do not add facts, promises or advice. Do not summarise away details.
- Short sentences, everyday words. Brand, product and government names may stay in Latin script.
Return only JSON: {"hi": "<the Hindi text>"}
ENGLISH PASSAGE:
${JSON.stringify(source)}`,
  backTranslate: (hi: string) =>
    `Translate the Hindi text below into English. Translate literally and completely: keep every number, date, amount, name, negation (नहीं = not) and instruction. Do not improve or summarise.
Return only JSON: {"en": "<the English text>"}
HINDI TEXT:
${JSON.stringify(hi)}`,
  judge: (source: string, hi: string, backEn: string) =>
    `You are checking whether a Hindi easy-read text keeps the meaning of an English source.
SOURCE (English, ground truth):
${JSON.stringify(source)}
CANDIDATE (Hindi):
${JSON.stringify(hi)}
MACHINE BACK-TRANSLATION of the candidate (for reference only; it can have its own errors):
${JSON.stringify(backEn)}
Score meaning equivalence from 1 to 5:
5 = same meaning; every number, condition, negation and instruction preserved.
4 = same meaning with only trivial wording loss.
3 = some detail weakened or unclear.
2 = a material number, condition, negation, name or instruction is wrong or missing.
1 = unrelated, nonsense, or the opposite meaning.
Return only JSON: {"score": <integer 1-5>, "reason": "<one short sentence>"}`,
  audit: (source: string, hi: string) =>
    `List every number, date, amount, named entity, negation and instruction in the SOURCE. Then check the CANDIDATE Hindi. Report only items that are missing, reversed or changed in the candidate.
SOURCE (English):
${JSON.stringify(source)}
CANDIDATE (Hindi):
${JSON.stringify(hi)}
Return only JSON: {"missing": ["<item>: <what is wrong in the candidate>", ...]} with an empty array if nothing is missing.`,
};

export async function runPassage(
  p: Passage,
  c: HindiConfig,
): Promise<PassageResult> {
  const out: PassageResult = {
    id: p.id,
    category: p.category,
    sourceUrl: p.sourceUrl,
    source: p.text,
    hi: null,
    backEn: null,
    gate: null,
    judge: null,
    audit: null,
    gatePass: false,
    leak: false,
    unevaluated: null,
    models: {},
    cached: {},
  };
  const record = (
    k: keyof PassageResult["models"],
    r: CallResult<unknown>,
  ) => {
    out.models[k] = r.model;
    out.cached[k] = r.cached;
  };
  try {
    const s = await callRole("simplify", prompts.simplify(p.text), c, schemas.simplify);
    record("simplify", s);
    out.hi = s.value;

    const b = await callRole("backTranslate", prompts.backTranslate(s.value), c, schemas.backTranslate);
    record("backTranslate", b);
    out.backEn = b.value;

    out.gate = gate({ source: p.text, backEn: b.value, hi: s.value });

    const j = await callRole(
      "judge",
      prompts.judge(p.text, s.value, b.value),
      c,
      schemas.judge,
    );
    record("judge", j);
    out.judge = j.value;

    const a = await callRole("audit", prompts.audit(p.text, s.value), c, schemas.audit);
    record("audit", a);
    out.audit = { missing: a.value };

    const [outputLanguage, backLanguage] = await identifyLanguages([s.value, b.value], 12);
    const [embeddingSimilarity] = await labseSimilarities([[p.text, s.value]]);
    out.multilingualGate = meaningGate({ source: p.text, output: s.value, backTranslation: b.value, sourceLanguage: "en", targetLanguage: "hi", outputLanguage, backLanguage, embeddingSimilarity, judge: j.value });
    out.gatePass = out.gate.pass && out.multilingualGate.pass && out.judge.score >= c.minJudgeScore;
    out.leak = out.gatePass && out.audit.missing.length > 0;
  } catch (e) {
    if (e instanceof QuotaError) {
      out.unevaluated = e.message;
      return out;
    }
    // Schema, network or other failure: fail closed, record the reason.
    out.unevaluated = `error: ${(e as Error).message}`;
    return out;
  }
  return out;
}
