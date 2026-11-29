import {
  AskError,
  ERROR_TEXT,
  LIMITS,
  CAUTION_TEXT,
  VISION_MODEL,
  buildPrompt,
  parseAskRequest,
  sanitiseAnswer,
  type AskRequest,
  type AskResult,
} from "./ask-core.ts";
import {
  disagreesWithPixels,
  isColourQuestion,
  isObjectColourQuestion,
  measureColours,
  pixelCheckText,
  type RGBA,
} from "./colour-measure.ts";

/** I/O the handler needs. The service worker supplies real ones; tests supply stubs. */
export interface AskDeps {
  /** Fetches image bytes from the extension (no page cookies, size and time bounded). */
  fetchImage(url: string): Promise<Blob>;
  /** Decodes, downscales and encodes to JPEG. Returns base64 without a data: prefix. */
  toJpegBase64(source: Blob): Promise<string>;
  /** One request to the loopback model. Returns the raw answer text. */
  generate(body: { model: string; prompt: string; images: string[] }): Promise<string>;
  /** Decoded pixels of the request's image, for colour measurement. No model is involved. */
  loadPixels(request: AskRequest): Promise<RGBA>;
}

export async function handleAskImage(request: AskRequest, deps: AskDeps): Promise<AskResult> {
  // Colour questions: the model answers with the plain prompt, and the pixels give an independent cross-check.
  // Every other question keeps the honesty prompt.
  const colour = isColourQuestion(request.question);
  let report: ReturnType<typeof measureColours> | undefined;
  let pixelCheck: string | undefined;
  try {
    if (colour) {
      report = measureColours(await deps.loadPixels(request));
      pixelCheck = pixelCheckText(report, isObjectColourQuestion(request.question));
    }
    const images: string[] = [];
    if ("imageDataUrl" in request) {
      images.push(request.imageDataUrl.slice(request.imageDataUrl.indexOf(",") + 1));
    } else {
      const blob = await deps.fetchImage(request.imageUrl);
      images.push(await deps.toJpegBase64(blob));
    }
    const raw = await deps.generate({
      model: VISION_MODEL,
      prompt: buildPrompt(request.question, colour ? "plain" : "honest"),
      images,
    });
    const clean = sanitiseAnswer(raw);
    if (!clean.ok) {
      const code = clean.reason === "empty" ? "empty-answer" : "invented-question";
      throw new AskError(code, ERROR_TEXT[code]);
    }
    if (!report) return { ok: true, source: "model", answer: clean.text };
    const caution = disagreesWithPixels(clean.text, report) ? CAUTION_TEXT : undefined;
    return { ok: true, source: "model", answer: clean.text, pixelCheck, caution };
  } catch (error) {
    // Unexpected failures keep only the error name as detail: never image bytes or page text.
    const err =
      error instanceof AskError
        ? error
        : new AskError(
            "bad-response",
            `${ERROR_TEXT["bad-response"]} (${error instanceof Error ? error.name : "unknown"})`,
          );
    return { ok: false, code: err.code, error: err.message, ...(pixelCheck ? { pixelCheck } : {}) };
  }
}

/**
 * chrome.runtime.onMessage listener. Accepts only this extension's own pages/content
 * scripts with a valid ask request; everything else is left for other listeners.
 */
export function createAskListener(
  deps: () => AskDeps,
  runtimeId: string,
) {
  return (message: unknown, sender: { id?: string } | undefined, reply: (r: AskResult) => void): boolean => {
    const request = parseAskRequest(message);
    if (!request) return false;
    if (sender?.id !== runtimeId) {
      reply({ ok: false, code: "bad-request", error: ERROR_TEXT["bad-request"] });
      return true;
    }
    void handleAskImage(request, deps()).then(reply);
    return true;
  };
}

/** Reads a response body, refusing anything over maxBytes (checked while streaming). */
export async function readLimited(response: Response, maxBytes: number): Promise<Blob> {
  const declared = Number(response.headers.get("content-length"));
  if (declared > maxBytes) throw new AskError("image-too-large", ERROR_TEXT["image-too-large"]);
  if (!response.body) {
    const blob = await response.blob();
    if (blob.size > maxBytes) throw new AskError("image-too-large", ERROR_TEXT["image-too-large"]);
    return blob;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AskError("image-too-large", ERROR_TEXT["image-too-large"]);
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[], { type: response.headers.get("content-type") || "" });
}

export function isAcceptableImageType(type: string): boolean {
  const t = type.split(";")[0].trim().toLowerCase();
  return /^image\/(jpeg|png|gif|webp|avif|bmp)$/.test(t);
}

/**
 * Fetches a cross-origin image from the extension. No cookies, no referrer, a hard
 * timeout, an image content type only, and a byte cap enforced while streaming.
 */
export async function fetchImageBlob(
  url: string,
  fetchFn: typeof fetch = fetch,
  maxBytes: number = LIMITS.maxSourceBytes,
  timeoutMs: number = LIMITS.fetchTimeoutMs,
): Promise<Blob> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError")
      throw new AskError("timeout", ERROR_TEXT.timeout);
    throw new AskError("image-unavailable", ERROR_TEXT["image-unavailable"]);
  }
  if (!response.ok || !isAcceptableImageType(response.headers.get("content-type") || ""))
    throw new AskError("image-unavailable", ERROR_TEXT["image-unavailable"]);
  return readLimited(response, maxBytes);
}
