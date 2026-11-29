/**
 * "Ask this image" + Alt+L quick panel: pure, dependency-free core shared by the
 * content script, the service worker and the unit tests.
 *
 * Privacy: image pixels only ever leave the browser toward LOOPBACK_ENDPOINT
 * (a local Ollama server). Nothing here names a remote host.
 */

export const ANSWER_PREFIX = "AI description, may be wrong:";

export const VISION_MODEL = "qwen2.5vl:3b";
export const LOOPBACK_ENDPOINT = "http://127.0.0.1:4148/api/generate";

export const LIMITS = Object.freeze({
  /** Largest image accepted from the network, before decoding. */
  maxSourceBytes: 6_000_000,
  /** Longest side of the image sent to the model. Smaller is faster on CPU. */
  maxSide: 768,
  /** Largest JPEG (base64 data URL) the content script may hand over. */
  maxDataUrlChars: 1_400_000,
  /** Largest question, in characters. */
  maxQuestionChars: 300,
  fetchTimeoutMs: 8_000,
  askTimeoutMs: 120_000,
});

/** Quick questions: the label is what the user sees; the prompt is what the model gets. */
export const QUICK_QUESTIONS: readonly { label: string; prompt: string }[] = [
  { label: "Describe it", prompt: "Describe this image." },
  { label: "What text is in it?", prompt: "What text is in this image?" },
  { label: "What colour is it?", prompt: "Describe the colour of this image." },
];

export type AskErrorCode =
  | "bad-request"
  | "image-unavailable"
  | "image-too-large"
  | "server-down"
  | "timeout"
  | "bad-response"
  | "empty-answer"
  | "invented-question";

export class AskError extends Error {
  constructor(
    readonly code: AskErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AskError";
  }
}

/** Plain-language messages. The user is always told what went wrong. */
export const ERROR_TEXT: Record<AskErrorCode, string> = {
  "bad-request": "That question or image could not be read. Try again.",
  "image-unavailable":
    "This image could not be read. The site may block access to it.",
  "image-too-large": "This image is too large to describe here.",
  "server-down":
    "The local vision model is not running on this computer (127.0.0.1:4148). Start Ollama with the qwen2.5vl:3b model, then try again.",
  timeout: "The local vision model took too long. Try again or use a smaller image.",
  "bad-response": "The local vision model returned something unexpected.",
  "empty-answer":
    "The local vision model gave no answer to that question. Try rewording it.",
  "invented-question":
    "The local vision model added questions of its own, so its answer was not shown. Try again or ask a shorter question.",
};

export type AskRequest =
  | { type: "lift-passport-ask-image"; question: string; imageDataUrl: string }
  | { type: "lift-passport-ask-image"; question: string; imageUrl: string };

export type AskResult =
  | {
      ok: true;
      source: "model";
      answer: string;
      /** Colour questions only: the deterministic pixel cross-check line. */
      pixelCheck?: string;
      /** Colour questions only: set when the model and the pixels clearly disagree. */
      caution?: string;
    }
  | { ok: false; code: AskErrorCode; error: string; pixelCheck?: string };

/** Shown when the model's colour answer and the pixel measurement clearly disagree. */
export const CAUTION_TEXT = "These disagree — treat with caution.";

/** The sentence a user hears and reads for a model answer. */
export function displayText(result: { answer: string }): string {
  return formatAnswer(result.answer);
}

/** Trims, collapses whitespace and bounds the question. Returns null when empty. */
export function normaliseQuestion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\s+/g, " ").trim().slice(0, LIMITS.maxQuestionChars);
  return text.length ? text : null;
}

/** The text a user hears and reads. Always starts with the required prefix. */
export function formatAnswer(answer: string): string {
  return `${ANSWER_PREFIX} ${answer.replace(/\s+/g, " ").trim()}`;
}

export function isHttpUrl(value: string): boolean {
  if (value.length > 4096) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const DATA_IMAGE = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

/** Validates a message from the content script. Anything else is ignored. */
export function parseAskRequest(message: unknown): AskRequest | null {
  if (!message || typeof message !== "object") return null;
  const m = message as Record<string, unknown>;
  if (m.type !== "lift-passport-ask-image") return null;
  const question = normaliseQuestion(m.question);
  if (!question) return null;
  if (typeof m.imageDataUrl === "string") {
    if (m.imageDataUrl.length > LIMITS.maxDataUrlChars) return null;
    if (!DATA_IMAGE.test(m.imageDataUrl)) return null;
    return { type: "lift-passport-ask-image", question, imageDataUrl: m.imageDataUrl };
  }
  if (typeof m.imageUrl === "string" && isHttpUrl(m.imageUrl))
    return { type: "lift-passport-ask-image", question, imageUrl: m.imageUrl };
  return null;
}

export function isLoopbackEndpoint(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      (u.protocol === "http:" || u.protocol === "https:") &&
      ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

/** Largest scale that keeps both sides within max. Never upscales. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Maps a quick-question label to its prompt. Unknown labels fall back to the typed text. */
export function promptFor(question: string): string {
  return QUICK_QUESTIONS.find((q) => q.label === question)?.prompt ?? question;
}

/**
 * Honesty instruction (the product default). The model must answer only what is visible,
 * say "I can't tell" when unsure, answer briefly, and never ask questions.
 */
export const HONEST_INSTRUCTION =
  'Use only what is clearly visible in the image. If you are not sure, or the detail is too small or unclear, say "I can\'t tell." Answer in one or two short sentences. Do not ask any questions.';

export type PromptMode = "honest" | "plain";

/** The text sent to the model for a question. "plain" is the pre-honesty prompt, kept for measurement. */
export function buildPrompt(question: string, mode: PromptMode = "honest"): string {
  const base = promptFor(question);
  return mode === "honest" ? `${HONEST_INSTRUCTION} Request: ${base}` : base;
}

/**
 * Generation limits sent with every request. Stop sequences end the answer at a line break or
 * at the first sign of the model writing its own questions or a numbered list.
 */
export const ANSWER_OPTIONS = Object.freeze({
  num_predict: 80,
  temperature: 0.1,
  stop: ["\n", "Question", "Answer:", "Q:", "A:", " 2.", " 2)"],
});

export type SanitiseResult =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "invented-question" | "not-prose" };

/**
 * Keeps only the first answer. Cuts at a line break, a numbered item, or a Q:/A: marker. Rejects an
 * answer that contains a question mark (the model asked something of its own). Keeps at most two sentences.
 */
export function sanitiseAnswer(raw: unknown): SanitiseResult {
  if (typeof raw !== "string") return { ok: false, reason: "empty" };
  const first = raw
    .replace(/^\s+/, "")
    .split(/\n|\s(?=\d{1,2}[.)]\s)|\s(?=(?:Question|Answer|Q|A)\s*:)/)[0]
    .replace(/\s+/g, " ")
    .trim();
  if (!first) return { ok: false, reason: "empty" };
  if (first.includes("?")) return { ok: false, reason: "invented-question" };
  // Structured junk (lists, brackets, runs of numbers) is not a description of the image.
  if (/[\[\]{}<>]/.test(first) || /(?:\d+(?:\.\d+)?\s*,\s*){4,}/.test(first))
    return { ok: false, reason: "not-prose" };
  const text = first.split(/(?<=[.!])\s+/).slice(0, 2).join(" ").trim();
  return text ? { ok: true, text } : { ok: false, reason: "empty" };
}

/** Quick-panel actions and the existing L3/passport response each one drives. */
export const QUICK_ACTIONS = [
  { id: "read", label: "Read it to me" },
  { id: "calmer", label: "Calmer" },
  { id: "bigger", label: "Bigger" },
  { id: "simpler", label: "Simpler" },
  { id: "fill", label: "Help me fill this" },
] as const;

export type QuickActionId = (typeof QUICK_ACTIONS)[number]["id"];

/**
 * Which L3 response states an action turns on, merged into the current ones.
 * "read" is speech only, so it returns null and the caller speaks the summary.
 */
export function statesForAction(
  id: QuickActionId,
  active: Record<string, boolean>,
): Record<string, boolean> | null {
  switch (id) {
    case "read":
      return null;
    case "calmer":
      return { ...active, overload: true };
    case "bigger":
      return { ...active, motor_difficulty: true };
    case "simpler":
      return { ...active, reading_difficulty: true };
    case "fill":
      return { ...active, form_struggle: true };
  }
}
