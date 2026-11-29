import { describe, expect, it, vi } from "vitest";
import {
  AskError,
  ANSWER_PREFIX,
  ERROR_TEXT,
  LIMITS,
  LOOPBACK_ENDPOINT,
  VISION_MODEL,
  fitWithin,
  formatAnswer,
  isLoopbackEndpoint,
  normaliseQuestion,
  parseAskRequest,
  promptFor,
  sanitiseAnswer,
  buildPrompt,
  HONEST_INSTRUCTION,
  ANSWER_OPTIONS,
  statesForAction,
} from "../../../passport/ask-core.ts";
import {
  createAskListener,
  fetchImageBlob,
  handleAskImage,
  isAcceptableImageType,
  readLimited,
  type AskDeps,
} from "../../../passport/ask-background.ts";

const PNG_URL = "data:image/png;base64,iVBORw0KGgo=";
const RUNTIME_ID = "lift-test-extension";

function deps(overrides: Partial<AskDeps> = {}): AskDeps {
  return {
    fetchImage: vi.fn(async () => new Blob(["x"], { type: "image/png" })),
    toJpegBase64: vi.fn(async () => "anBlZw=="),
    generate: vi.fn(async () => "  A red   square.\n"),
    loadPixels: vi.fn(async () => ({ data: new Uint8Array(4), width: 1, height: 1 })),
    ...overrides,
  };
}

describe("message validation (content → service worker)", () => {
  it("accepts a data-URL image request and a cross-origin http(s) URL request", () => {
    expect(
      parseAskRequest({ type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: PNG_URL }),
    ).toMatchObject({ imageDataUrl: PNG_URL, question: "Describe it" });
    expect(
      parseAskRequest({
        type: "lift-passport-ask-image",
        question: "What text is in it?",
        imageUrl: "https://images.example.org/a.jpg",
      }),
    ).toMatchObject({ imageUrl: "https://images.example.org/a.jpg" });
  });

  it("rejects other message types, blank questions and non-object input", () => {
    expect(parseAskRequest({ type: "lift-passport-status", question: "x", imageUrl: "https://a.test/i.png" })).toBeNull();
    expect(parseAskRequest({ type: "lift-passport-ask-image", question: "   ", imageUrl: "https://a.test/i.png" })).toBeNull();
    expect(parseAskRequest(null)).toBeNull();
    expect(parseAskRequest("lift-passport-ask-image")).toBeNull();
  });

  it("rejects non-http image URLs and non-raster data URLs", () => {
    const base = { type: "lift-passport-ask-image", question: "Describe it" };
    expect(parseAskRequest({ ...base, imageUrl: "file:///etc/passwd" })).toBeNull();
    expect(parseAskRequest({ ...base, imageUrl: "javascript:alert(1)" })).toBeNull();
    expect(parseAskRequest({ ...base, imageDataUrl: "data:image/svg+xml;base64,PHN2Zz4=" })).toBeNull();
    expect(parseAskRequest({ ...base, imageDataUrl: "data:text/html;base64,PGI+" })).toBeNull();
  });

  it("rejects an oversized data URL before it reaches the model", () => {
    const huge = "data:image/jpeg;base64," + "A".repeat(LIMITS.maxDataUrlChars);
    expect(parseAskRequest({ type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: huge })).toBeNull();
  });

  it("bounds and normalises the question text", () => {
    expect(normaliseQuestion("  What   colour\n\tis it?  ")).toBe("What colour is it?");
    expect(normaliseQuestion("x".repeat(LIMITS.maxQuestionChars + 50))).toHaveLength(LIMITS.maxQuestionChars);
    expect(normaliseQuestion("   ")).toBeNull();
    expect(normaliseQuestion(42)).toBeNull();
  });
});

describe("answers are always announced with the required prefix", () => {
  it("formats every answer with the exact prefix and clean whitespace", () => {
    expect(ANSWER_PREFIX).toBe("AI description, may be wrong:");
    expect(formatAnswer("  A red\n square. ")).toBe("AI description, may be wrong: A red square.");
  });

  it("maps each quick question to its own model prompt", () => {
    expect(promptFor("Describe it")).toBe("Describe this image.");
    expect(promptFor("What text is in it?")).toBe("What text is in this image?");
    expect(promptFor("What colour is it?")).toBe("Describe the colour of this image.");
    expect(promptFor("Is the sole white?")).toBe("Is the sole white?");
  });
});

describe("loopback-only model endpoint", () => {
  it("only ever targets the local Ollama port", () => {
    expect(LOOPBACK_ENDPOINT).toBe("http://127.0.0.1:4148/api/generate");
    expect(VISION_MODEL).toBe("qwen2.5vl:3b");
    expect(isLoopbackEndpoint(LOOPBACK_ENDPOINT)).toBe(true);
    expect(isLoopbackEndpoint("https://api.example.com/v1")).toBe(false);
    expect(isLoopbackEndpoint("http://user:pw@127.0.0.1:4148/")).toBe(false);
  });

  it("scales images down, never up", () => {
    expect(fitWithin(3000, 1500, 768)).toEqual({ width: 768, height: 384 });
    expect(fitWithin(300, 200, 768)).toEqual({ width: 300, height: 200 });
  });
});

describe("handleAskImage", () => {
  it("sends the question and the pixels to the model and returns the cleaned answer", async () => {
    const d = deps();
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/jpeg;base64,anBlZw==" },
      d,
    );
    expect(d.generate).toHaveBeenCalledWith({
      model: "qwen2.5vl:3b",
      prompt: buildPrompt("Describe it", "honest"),
      images: ["anBlZw=="],
    });
    expect(result).toEqual({ ok: true, source: "model", answer: "A red square." });
    expect(d.fetchImage).not.toHaveBeenCalled();
  });

  it("fetches a cross-origin image through the extension before answering", async () => {
    const d = deps();
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageUrl: "https://cdn.example.org/p.jpg" },
      d,
    );
    expect(d.fetchImage).toHaveBeenCalledWith("https://cdn.example.org/p.jpg");
    expect(d.toJpegBase64).toHaveBeenCalled();
    expect(result.ok).toBe(true);
  });

  it("reports a stopped local server plainly, with the fixed plain text", async () => {
    const d = deps({ generate: vi.fn(async () => { throw new AskError("server-down", ERROR_TEXT["server-down"]); }) });
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/png;base64,AAAA" },
      d,
    );
    expect(result).toEqual({ ok: false, code: "server-down", error: ERROR_TEXT["server-down"] });
    expect(result.ok === false && result.error).toContain("127.0.0.1:4148");
  });

  it("refuses an empty answer instead of showing a blank one", async () => {
    const d = deps({ generate: vi.fn(async () => "   ") });
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/png;base64,AAAA" },
      d,
    );
    expect(result).toMatchObject({ ok: false, code: "empty-answer" });
  });

  it("maps unexpected failures to a plain bad-response, not a stack trace", async () => {
    const d = deps({ generate: vi.fn(async () => { throw new TypeError("boom"); }) });
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/png;base64,AAAA" },
      d,
    );
    expect(result).toEqual({
      ok: false,
      code: "bad-response",
      error: `${ERROR_TEXT["bad-response"]} (TypeError)`,
    });
  });

  it("passes through a fetch failure with its own plain code", async () => {
    const d = deps({ fetchImage: vi.fn(async () => { throw new AskError("image-too-large", ERROR_TEXT["image-too-large"]); }) });
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageUrl: "https://a.test/big.jpg" },
      d,
    );
    expect(result).toMatchObject({ ok: false, code: "image-too-large" });
  });
});

describe("message listener (sender and routing)", () => {
  it("ignores messages that are not ask requests, leaving other listeners to answer", () => {
    const listener = createAskListener(() => deps(), RUNTIME_ID);
    const reply = vi.fn();
    expect(listener({ type: "lift-passport-probe" }, { id: RUNTIME_ID }, reply)).toBe(false);
    expect(reply).not.toHaveBeenCalled();
  });

  it("refuses requests from any other extension or page with a bad-request reply", () => {
    const d = deps();
    const listener = createAskListener(() => d, RUNTIME_ID);
    const reply = vi.fn();
    const handled = listener(
      { type: "lift-passport-ask-image", question: "Describe it", imageUrl: "https://a.test/i.png" },
      { id: "some-other-extension" },
      reply,
    );
    expect(handled).toBe(true);
    expect(reply).toHaveBeenCalledWith({ ok: false, code: "bad-request", error: ERROR_TEXT["bad-request"] });
    expect(d.generate).not.toHaveBeenCalled();
  });

  it("answers the extension's own request asynchronously and keeps the channel open", async () => {
    const d = deps();
    const listener = createAskListener(() => d, RUNTIME_ID);
    const reply = vi.fn();
    expect(
      listener({ type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/png;base64,AAAA" }, { id: RUNTIME_ID }, reply),
    ).toBe(true);
    await vi.waitFor(() => expect(reply).toHaveBeenCalledTimes(1));
    expect(reply).toHaveBeenCalledWith({ ok: true, source: "model", answer: "A red square." });
  });
});

describe("cross-origin image fetch limits", () => {
  const png = () => new Blob([new Uint8Array(10)], { type: "image/png" });

  it("uses no cookies, no referrer and a timeout signal", async () => {
    const fetchFn = vi.fn(async () => new Response(png(), { headers: { "content-type": "image/png" } }));
    await fetchImageBlob("https://a.test/i.png", fetchFn as any);
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect(init.signal).toBeDefined();
  });

  it("returns the blob for an image response", async () => {
    const fetchFn = vi.fn(async () => new Response(png(), { headers: { "content-type": "image/png" } }));
    const blob = await fetchImageBlob("https://a.test/i.png", fetchFn as any);
    expect(blob.size).toBe(10);
  });

  it("refuses non-image, error and SVG responses", async () => {
    const html = vi.fn(async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    await expect(fetchImageBlob("https://a.test/", html as any)).rejects.toMatchObject({ code: "image-unavailable" });
    const missing = vi.fn(async () => new Response("", { status: 404, headers: { "content-type": "image/png" } }));
    await expect(fetchImageBlob("https://a.test/", missing as any)).rejects.toMatchObject({ code: "image-unavailable" });
    expect(isAcceptableImageType("image/svg+xml")).toBe(false);
    expect(isAcceptableImageType("image/jpeg; charset=binary")).toBe(true);
  });

  it("refuses an image whose declared length is over the cap", async () => {
    const big = new Response(png(), { headers: { "content-type": "image/png", "content-length": String(LIMITS.maxSourceBytes + 1) } });
    await expect(readLimited(big, LIMITS.maxSourceBytes)).rejects.toMatchObject({ code: "image-too-large" });
  });

  it("stops reading a streamed image that grows past the cap", async () => {
    const chunk = new Uint8Array(600);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 50) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const response = new Response(stream, { headers: { "content-type": "image/png" } });
    await expect(readLimited(response, 2000)).rejects.toMatchObject({ code: "image-too-large" });
  });

  it("reports a timed-out fetch as a timeout, not a generic failure", async () => {
    const fetchFn = vi.fn(async () => {
      throw new DOMException("slow", "TimeoutError");
    });
    await expect(fetchImageBlob("https://a.test/", fetchFn as any)).rejects.toMatchObject({ code: "timeout" });
  });
});

describe("quick panel actions map to existing L3 responses", () => {
  it("Calmer, Bigger, Simpler and Help me fill this turn on their existing response states", () => {
    expect(statesForAction("calmer", {})).toEqual({ overload: true });
    expect(statesForAction("bigger", {})).toEqual({ motor_difficulty: true });
    expect(statesForAction("simpler", {})).toEqual({ reading_difficulty: true });
    expect(statesForAction("fill", {})).toEqual({ form_struggle: true });
  });

  it("keeps states the page already has, so one choice never undoes another", () => {
    expect(statesForAction("bigger", { overload: true })).toEqual({ overload: true, motor_difficulty: true });
  });

  it("Read it to me is speech only and changes no response state", () => {
    expect(statesForAction("read", { overload: true })).toBeNull();
  });
});

describe("sanitiser: first answer only, no invented follow-up questions", () => {
  it("cuts the run-on example to its first answer", () => {
    expect(
      sanitiseAnswer("The bridge is red. 2. What is the bridge made of? Answer: The bridge is made of steel."),
    ).toEqual({ ok: true, text: "The bridge is red." });
  });

  it("stops at a line break, a Q:/A: marker or a numbered item", () => {
    expect(sanitiseAnswer("\nA brown sole.\nQ: anything else?")).toEqual({ ok: true, text: "A brown sole." });
    expect(sanitiseAnswer("A stop sign. Answer: red")).toEqual({ ok: true, text: "A stop sign." });
    expect(sanitiseAnswer("A tomato 1) red")).toEqual({ ok: true, text: "A tomato" });
  });

  it("rejects an answer that asks a question of its own", () => {
    expect(sanitiseAnswer("The bridge is red. What is it made of?")).toEqual({ ok: false, reason: "invented-question" });
    expect(sanitiseAnswer("Is it a bridge?")).toEqual({ ok: false, reason: "invented-question" });
  });

  it("rejects structured junk such as number lists and brackets", () => {
    expect(sanitiseAnswer("ids = [0, 0.26, 0.64, 0.5]")).toEqual({ ok: false, reason: "not-prose" });
    expect(sanitiseAnswer("ids = [0, 1, 2, 3, 4, 5, 6, 7]")).toEqual({ ok: false, reason: "not-prose" });
    expect(sanitiseAnswer("Scores 1, 2, 3 are fine.")).toEqual({ ok: true, text: "Scores 1, 2, 3 are fine." });
  });

  it("keeps at most two sentences and normalises whitespace", () => {
    expect(sanitiseAnswer("One.   Two!  Three. Four.")).toEqual({ ok: true, text: "One. Two!" });
    expect(sanitiseAnswer("  A   red\tsquare. ")).toEqual({ ok: true, text: "A red square." });
  });

  it("treats empty or non-text output as empty, and keeps an honest 'I can't tell'", () => {
    expect(sanitiseAnswer("")).toEqual({ ok: false, reason: "empty" });
    expect(sanitiseAnswer("   \n ")).toEqual({ ok: false, reason: "empty" });
    expect(sanitiseAnswer(undefined)).toEqual({ ok: false, reason: "empty" });
    expect(sanitiseAnswer("I can't tell.")).toEqual({ ok: true, text: "I can't tell." });
  });

  it("maps a rejected answer to a plain error, never shows it", async () => {
    const d = deps({ generate: vi.fn(async () => "The bridge is red. Is it steel?") });
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/png;base64,AAAA" },
      d,
    );
    expect(result).toEqual({ ok: false, code: "invented-question", error: ERROR_TEXT["invented-question"] });
  });
});

describe("honesty prompt and generation limits", () => {
  it("tells the model to use only what is visible, to say I can't tell, and not to ask questions", () => {
    expect(HONEST_INSTRUCTION).toContain("clearly visible");
    expect(HONEST_INSTRUCTION).toContain("I can't tell");
    expect(HONEST_INSTRUCTION).toContain("Do not ask any questions");
    expect(buildPrompt("Describe it", "honest")).toContain("Describe this image.");
    expect(buildPrompt("Describe it", "plain")).toBe("Describe this image.");
  });

  it("caps output length and ends the answer at line breaks and run-on markers", () => {
    expect(ANSWER_OPTIONS.num_predict).toBeLessThanOrEqual(120);
    expect(ANSWER_OPTIONS.stop).toEqual(expect.arrayContaining(["\n", "Answer:", " 2."]));
  });
});
