import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadavg } from "node:os";
import { composeAlt, type AltContext } from "./alt-compose.ts";
import type { FixerConfig } from "./types.ts";
export interface VisionDescription {
  text: string;
  source: string;
  imageHash: string;
  cached: boolean;
  modelDigest?: string;
  rejection?: string;
  proposal?: string;
  decorative?: boolean;
  altSource?: string;
}
export interface VisionProvider {
  describe(image: Buffer, context?: AltContext): Promise<VisionDescription>;
}
const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
export function gateModelAlt(
  raw: string,
  c: FixerConfig,
  ocr = "",
  purpose?: string | AltContext,
): {
  text: string | null;
  reason?: string;
  source?: string;
  decorative?: boolean;
} {
  const context: AltContext =
    typeof purpose === "string" ? { purpose, ocr } : { ...purpose, ocr };
  const composed = composeAlt(raw.trim(), context, c.vision.maxAltChars);
  let text = composed.text;
  if (composed.decorative)
    return { text: "", source: composed.source, decorative: true };
  if (
    !text ||
    text.length > c.vision.maxAltChars ||
    /[.!?]\s+\p{Lu}/u.test(text)
  )
    return { text: null, reason: "Empty or over-long composed alt" };
  if (
    /[<>{}]/.test(text) ||
    /\b(?:maybe|possibly|probably|uncertain|not sure|cannot tell)\b/i.test(
      text,
    ) ||
    /^(?:unknown|uncertain|cannot|i can.?t|i cannot|unable|not sure|no image)/i.test(
      text,
    )
  )
    return { text: null, reason: "Uncertain or non-caption model output" };
  if (
    composed.logo ||
    composed.source?.startsWith("functional") ||
    composed.source?.startsWith("caption:")
  )
    return { text, source: composed.source };
  const words = context.language && !/^en(?:-|$)/i.test(context.language)
    ? [...new Intl.Segmenter(context.language, { granularity: "word" }).segment(text)].filter(s => s.isWordLike).map(s => s.segment.toLowerCase())
    : text.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  const meaningful = words.filter(
    (w) =>
      (context.language && !/^en(?:-|$)/i.test(context.language) ? w.length >= 1 : w.length >= 3) &&
      !c.altQualityPolicy.genericWords.includes(w) &&
      !c.vision.genericWords.includes(w),
  );
  if (
    !composed.textRead &&
    new Set(meaningful).size < c.vision.minSpecificWords
  )
    return {
      text: null,
      reason: "Generic model caption lacks specific descriptive words",
    };
  if (!words.some((w) => !c.vision.nonDescriptiveWords.includes(w)))
    return {
      text: null,
      reason: "Generic shape/background-only caption; needs description",
    };
  const visible = ocr.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const spoken = new Set(
    text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [],
  );
  const readsText =
    composed.textRead ||
    /\b(?:text|words?|letters?|sign|label(?:ed)?|cover|written|reads?|says?)\b/i.test(
      text,
    ) ||
    visible.some((w) => ["no", "not", "closed", "stop"].includes(w));
  if (readsText && visible.some((w) => !spoken.has(w)))
    return {
      text: null,
      reason: "Model caption omits or contradicts high-confidence visible OCR",
    };

  return { text };
}
let queue: Promise<unknown> = Promise.resolve();
export class OllamaVisionProvider implements VisionProvider {
  calls = 0;
  cacheHits = 0;
  private modelIdentity?: Promise<string>;
  private unavailable = false;
  constructor(
    private c: FixerConfig,
    private cacheDir: string,
    private request: typeof fetch = fetch,
  ) {
    if (/(?:[-:]cloud)(?:$|:)/i.test(c.vision.local.model))
      throw new Error("Only local, installed VLM models are permitted");
    const u = new URL(c.vision.local.baseUrl);
    if (
      u.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
      u.username ||
      u.password
    )
      throw new Error("Local VLM endpoint must be loopback HTTP");
    mkdirSync(cacheDir, { recursive: true });
  }
  private identity() {
    return (this.modelIdentity ??= (async () => {
      const r = await this.request(this.c.vision.local.baseUrl + "/api/tags", {
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw new Error("Local VLM model inventory unavailable");
      const data = (await r.json()) as {
        models?: { name: string; digest: string }[];
      };
      const found = data.models?.find(
        (m) =>
          m.name === this.c.vision.local.model ||
          m.name === this.c.vision.local.model + ":latest",
      );
      if (!found?.digest)
        throw new Error(
          "Configured local VLM is not installed; no automatic pull",
        );
      return found.digest;
    })());
  }
  async describe(
    image: Buffer,
    context: AltContext = {},
  ): Promise<VisionDescription> {
    const run = () => this.infer(image, context);
    const result = queue.then(run, run);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  private async infer(
    image: Buffer,
    context: AltContext,
  ): Promise<VisionDescription> {
    const imageHash = hash(image),
      source = "model (local): " + this.c.vision.local.model;
    if (this.unavailable)
      return {
        text: "",
        source,
        imageHash,
        cached: false,
        rejection: "Local VLM unavailable for this page",
      };
    try {
      const modelDigest = await this.identity();
      const key =
        imageHash +
        "-" +
        hash(
          modelDigest +
            JSON.stringify({
              prompt: this.c.vision.local.prompt,
              language: context.language,
              maxTokens: this.c.vision.local.maxTokens,
              stop: this.c.vision.local.stop,
            }),
        ).slice(0, 20);
      const path = join(this.cacheDir, key + ".json");
      let raw: string,
        doneReason: string | undefined,
        cached = false;
      if (existsSync(path)) {
        const entry = JSON.parse(readFileSync(path, "utf8"));
        if (
          entry.imageHash !== imageHash ||
          entry.modelDigest !== modelDigest ||
          typeof entry.response !== "string"
        )
          throw new Error("Local VLM cache identity mismatch");
        raw = entry.response;
        doneReason = entry.doneReason;
        cached = true;
        this.cacheHits++;
      } else {
        while (loadavg()[0] > this.c.vision.local.maxSystemLoad)
          await new Promise((r) => setTimeout(r, 5000));
        this.calls++;
        const r = await this.request(
          this.c.vision.local.baseUrl + "/api/generate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(this.c.vision.local.timeoutMs),
            body: JSON.stringify({
              model: this.c.vision.local.model,
              prompt: this.c.vision.local.prompt + (context.language ? ` Write only in language ${context.language}. Return an empty string if unsupported.` : ""),
              images: [image.toString("base64")],
              stream: false,
              keep_alive: this.c.vision.local.keepAlive,
              options: {
                temperature: 0,
                num_predict: this.c.vision.local.maxTokens,
                num_ctx: 2048,
                num_thread: this.c.vision.local.threads,
                seed: 0,
                stop: this.c.vision.local.stop,
              },
            }),
          },
        );
        if (!r.ok) throw new Error("Local VLM HTTP " + r.status);
        const data = (await r.json()) as {
          response?: string;
          done?: boolean;
          done_reason?: string;
        };
        if (typeof data.response !== "string" || !data.done)
          throw new Error("Local VLM returned an unfinished caption");
        raw = data.response;
        doneReason = data.done_reason;
        writeFileSync(
          path,
          JSON.stringify(
            {
              imageHash,
              modelDigest,
              model: this.c.vision.local.model,
              promptHash: hash(this.c.vision.local.prompt),
              response: raw,
              doneReason,
            },
            null,
            2,
          ),
        );
      }
      const quality =
        doneReason === "length"
          ? {
              text: null,
              reason: "Model token budget exhausted before completion",
            }
          : gateModelAlt(raw, this.c, context.ocr, context);
      return {
        text: quality.text || "",
        source,
        imageHash,
        cached,
        modelDigest,
        rejection: quality.reason,
        decorative: quality.decorative,
        altSource: quality.source,
        proposal: raw,
      };
    } catch (error) {
      this.unavailable = true;
      return {
        text: "",
        source,
        imageHash,
        cached: false,
        rejection: error instanceof Error ? error.message : "Local VLM failed",
      };
    }
  }
}
