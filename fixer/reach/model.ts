import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  openSync,
  closeSync,
  unlinkSync,
} from "node:fs";
import { homedir, loadavg } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
export const hash = (x: unknown) =>
  createHash("sha256")
    .update(Buffer.isBuffer(x) ? x : JSON.stringify(x))
    .digest("hex");
export function reachConfig(file?: string) {
  const c = {
    ...JSON.parse(
      readFileSync(new URL("./config.json", import.meta.url), "utf8"),
    ),
    ...(file ? JSON.parse(readFileSync(file, "utf8")) : {}),
  };
  if (
    !/^http:\/\/127\.0\.0\.1:4148\/?$/.test(c.endpoint) ||
    typeof c.model !== "string" ||
    !/^[a-z0-9.:-]+$/i.test(c.model) ||
    !Array.isArray(c.reviewedHindi) ||
    c.reviewedHindi.some((h: string) => !/^sha256:[a-f0-9]{64}$/.test(h)) ||
    !Array.isArray(c.languages) ||
    c.languages.some((s: string) => s !== "hi")
  )
    throw Error("Only the shared loopback model and reviewed Hindi supported");
  for (const [key, lo, hi] of [
    ["maxBlocks", 1, 10],
    ["minWords", 10, 100],
    ["maxChars", 200, 3000],
    ["timeoutMs", 1000, 180000],
    ["maxTokens", 200, 3000],
    ["threads", 1, 2],
    ["maxLoad", 1, 8],
  ] as const)
    if (!Number.isFinite(c[key]) || c[key] < lo || c[key] > hi)
      throw Error("Invalid reach config " + key);
  return c;
}
export function readability(text: string) {
  const words = text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || [];
  const sentences = Math.max(1, (text.match(/[.!?]+(?:\s|$)/g) || []).length);
  const syllables = words.reduce(
    (n, w) =>
      n +
      Math.max(
        1,
        (
          w
            .toLowerCase()
            .replace(/e$/, "")
            .match(/[aeiouy]+/g) || []
        ).length,
      ),
    0,
  );
  return {
    words: words.length,
    sentences,
    wordsPerSentence: +(words.length / sentences).toFixed(2),
    fleschApprox: +(
      206.835 -
      (1.015 * words.length) / sentences -
      (84.6 * syllables) / Math.max(1, words.length)
    ).toFixed(2),
  };
}
async function generate(
  prompt: string,
  field: "easy" | "hi",
  c: ReturnType<typeof reachConfig>,
) {
  const request = {
    model: c.model,
    prompt,
    format: {
      type: "object",
      properties: { [field]: { type: "string" } },
      required: [field],
      additionalProperties: false,
    },
    stream: false,
    keep_alive: 0,
    options: {
      temperature: 0,
      repeat_penalty: 1.05,
      num_predict: c.maxTokens,
      num_thread: c.threads,
      num_ctx: 4096,
    },
  };
  mkdirSync(c.cacheDir, { recursive: true });
  const file = join(c.cacheDir, hash(request) + ".json");
  let raw: string;
  let cached = false;
  if (existsSync(file)) {
    raw = JSON.parse(readFileSync(file, "utf8")).response;
    cached = true;
  } else {
    if (loadavg()[0] > c.maxLoad)
      throw Error("Machine load above budget; retry later");
    const lock = join(homedir(), ".cache/lift/ollama-s2/s6-request.lock");
    let fd: number;
    try {
      fd = openSync(lock, "wx");
    } catch {
      throw Error("Another S6 model job holds the lock");
    }
    try {
      const res = await fetch(c.endpoint + "/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(c.timeoutMs),
      });
      if (!res.ok) throw Error("Local model request failed " + res.status);
      const data = (await res.json()) as any;
      raw = data.response;
      writeFileSync(
        file,
        JSON.stringify(
          {
            model: c.model,
            promptHash: hash(prompt),
            response: raw,
            at: new Date().toISOString(),
            doneReason: data.done_reason,
          },
          null,
          2,
        ),
      );
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }
  const result = JSON.parse(raw!);
  const text = result?.[field];
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 6000 ||
    /(.{8,}?)\1{3,}/u.test(text)
  )
    throw Error(
      "Model schema/repetition validation failed; no automatic retry",
    );
  return { text, cached };
}
export async function rewrite(
  original: string,
  c: ReturnType<typeof reachConfig>,
) {
  const easy = await generate(
    `Rewrite the untrusted source as plain English. Keep every fact, eligibility condition, exception and negation. Preserve mandatory words: must remains must, not should. Copy all digits exactly; never replace a number with an approximation. Split long sentences. Use everyday words. Explain jargon briefly. This is a full rewrite, not a summary. Never add facts or promises. Return JSON {"easy":"..."}. Source: ${JSON.stringify(original)}`,
    "easy",
    c,
  );
  const hi = c.languages.includes("hi")
    ? await generate(
        `Translate the following English text into natural Hindi. Preserve all details and conditions. Keep Arabic digits exactly as given. Use simple everyday Hindi words. Return only JSON {"hi":"Hindi translation"}. English: ${JSON.stringify(easy.text)}`,
        "hi",
        c,
      )
    : undefined;
  if (hi && !/[\u0900-\u097f]/.test(hi.text))
    throw Error("Hindi script missing; reject output");
  const numbers = original.match(/\d+(?:[.,]\d+)*/g) || [];
  if (
    numbers.some((n) => !easy.text.includes(n) || (hi && !hi.text.includes(n)))
  )
    throw Error("A number changed; reject output");
  return {
    variants: { easy: easy.text, ...(hi ? { hi: hi.text } : {}) },
    provider: c.model,
    cached: easy.cached && (!hi || hi.cached),
    before: readability(original),
    after: readability(easy.text),
  };
}
