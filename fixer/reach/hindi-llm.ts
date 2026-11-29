// Free-tier Gemini client for the Hindi meaning gate.
// - Model ids come from hindi.config.json (roles -> ordered model chains). Nothing is hard-coded here.
// - Every call is cached on disk, keyed by model + prompt hash. The API key is sent only as a header
//   and is never written to the cache or to any error message.
// - On HTTP 429 the next model in the role's chain is used. No same-model retries.
// - Output is validated with a local schema. A schema failure fails the item; it is not retried.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

export type Role = "simplify" | "backTranslate" | "judge" | "audit";

export interface HindiConfig {
  roles: Record<Role, { models: string[] }>;
  cacheDir: string;
  timeoutMs: number;
  maxOutputTokens: number;
  minJudgeScore: number;
  enabled: boolean;
}

// Quota (429) or temporary unavailability (503): the caller switches to the next model in the chain.
export class QuotaError extends Error {
  constructor(public model: string, public status = 429) {
    super(`HTTP ${status} on ${model}`);
  }
}

export class SchemaError extends Error {}

export interface CallResult<T> {
  value: T;
  model: string;
  cached: boolean;
}

export const hashKey = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

// Parse the JSON object from model text. Accepts code fences, and "thinking" models that write
// prose before the answer: the answer is the LAST complete JSON object in the text.
// Anything else is a schema failure (no retry).
export function parseJsonObject(text: string): Record<string, unknown> {
  const stripped = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const attempt = (s: string) => {
    try {
      const v = JSON.parse(s);
      return v && typeof v === "object" && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };
  const whole = attempt(stripped);
  if (whole) return whole;
  // Scan candidate objects from the end; the first (i.e. last) that parses wins.
  const ends: number[] = [];
  for (let j = stripped.length - 1; j >= 0; j--) if (stripped[j] === "}") ends.push(j);
  for (let i = stripped.lastIndexOf("{"); i >= 0; i = stripped.lastIndexOf("{", i - 1)) {
    for (const j of ends) {
      if (j <= i) break;
      const v = attempt(stripped.slice(i, j + 1));
      if (v) return v;
    }
    if (i === 0) break;
  }
  throw new SchemaError("model output has no valid JSON object");
}

export const schemas = {
  simplify: (o: Record<string, unknown>) => {
    if (typeof o.hi !== "string" || !o.hi.trim() || o.hi.length > 4000)
      throw new SchemaError("simplify: hi must be a non-empty string");
    return o.hi;
  },
  backTranslate: (o: Record<string, unknown>) => {
    if (typeof o.en !== "string" || !o.en.trim() || o.en.length > 4000)
      throw new SchemaError("backTranslate: en must be a non-empty string");
    return o.en;
  },
  judge: (o: Record<string, unknown>) => {
    const s = o.score;
    if (!Number.isInteger(s) || (s as number) < 1 || (s as number) > 5)
      throw new SchemaError("judge: score must be an integer 1-5");
    if (typeof o.reason !== "string" || o.reason.length > 400)
      throw new SchemaError("judge: reason must be a short string");
    return { score: s as number, reason: o.reason };
  },
  audit: (o: Record<string, unknown>) => {
    if (!Array.isArray(o.missing) || o.missing.some((x) => typeof x !== "string"))
      throw new SchemaError("audit: missing must be an array of strings");
    return o.missing as string[];
  },
};

// One Gemini generateContent call with disk cache. Throws QuotaError on 429.
export async function geminiCall(
  model: string,
  prompt: string,
  c: HindiConfig,
): Promise<{ text: string; cached: boolean }> {
  const request = {
    model,
    prompt,
    temperature: 0,
    maxOutputTokens: c.maxOutputTokens,
  };
  mkdirSync(c.cacheDir, { recursive: true });
  const file = join(c.cacheDir, hashKey(request) + ".json");
  if (existsSync(file)) {
    const cached = JSON.parse(readFileSync(file, "utf8"));
    return { text: cached.text, cached: true };
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw Error("GEMINI_API_KEY is not set (load ~/.config/lift/lift.env)");
  const res = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: c.maxOutputTokens,
      },
    }),
    signal: AbortSignal.timeout(c.timeoutMs),
  });
  if (res.status === 429 || res.status === 503)
    throw new QuotaError(model, res.status);
  if (!res.ok) throw Error(`Gemini ${model} failed with HTTP ${res.status}`);
  const data = (await res.json()) as any;
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((p: { text?: string }) => p.text || "")
    .join("");
  if (!text.trim()) throw new SchemaError(`${model} returned no text`);
  writeFileSync(
    file,
    JSON.stringify(
      { model, promptHash: hashKey(prompt), text, at: new Date().toISOString() },
      null,
      2,
    ),
  );
  return { text, cached: false };
}

// Call a role: walk its model chain on 429/503, validate the JSON, never retry on schema failure.
export async function callRole<T>(
  role: Role,
  prompt: string,
  c: HindiConfig,
  validate: (o: Record<string, unknown>) => T,
): Promise<CallResult<T>> {
  for (const model of c.roles[role].models) {
    try {
      const r = await geminiCall(model, prompt, c);
      return {
        value: validate(parseJsonObject(r.text)),
        model,
        cached: r.cached,
      };
    } catch (e) {
      if (e instanceof QuotaError) continue; // switch model, no same-model retry
      throw e;
    }
  }
  throw new QuotaError(`all models for role ${role} are over quota or unavailable`, 429);
}
