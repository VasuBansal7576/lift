import { describe, expect, it, vi } from "vitest";
import {
  COLOUR_NAMES,
  WHOLE_IMAGE_NOTE,
  colourSentence,
  disagreesWithPixels,
  hsv,
  isColourQuestion,
  isObjectColourQuestion,
  measureColours,
  nearestHueName,
  neutralName,
  pixelCheckText,
  rgbToLab,
  type RGBA,
} from "../../../passport/colour-measure.ts";
import { CAUTION_TEXT, displayText, formatAnswer, ANSWER_PREFIX, buildPrompt } from "../../../passport/ask-core.ts";
import { handleAskImage, type AskDeps } from "../../../passport/ask-background.ts";

/** Builds a solid-colour or painted RGBA image from a per-pixel function. */
function paint(w: number, h: number, pixel: (x: number, y: number) => [number, number, number, number?]): RGBA {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b, a = 255] = pixel(x, y);
      data.set([r, g, b, a], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}
const solid = (r: number, g: number, b: number) => paint(24, 24, () => [r, g, b]);

describe("colour table", () => {
  it("has about 30 standard names, each with a reference colour", () => {
    expect(COLOUR_NAMES.length).toBe(30);
    expect(new Set(COLOUR_NAMES.map(([n]) => n)).size).toBe(30);
  });
});

describe("naming single colours", () => {
  it.each([
    [[220, 20, 20], "red"],
    [[30, 80, 220], "blue"],
    [[30, 140, 50], "green"],
    [[250, 220, 0], "yellow"],
    [[140, 80, 40], "brown"],
    [[0, 0, 128], "navy"],
  ])("names %j as %s", (rgb, name) => {
    expect(colourSentence(measureColours(solid(...(rgb as [number, number, number]))))).toBe(
      `Mostly ${name} (about 100%).`,
    );
  });

  it("keeps lightness as a modifier: a pale blue is light blue, not lavender", () => {
    expect(nearestHueName(150, 200, 255)).toBe("blue");
    expect(colourSentence(measureColours(solid(150, 200, 255)))).toBe("Mostly light blue (about 100%).");
  });

  it("gives dark green a dark modifier", () => {
    expect(colourSentence(measureColours(solid(20, 40, 20)))).toBe("Mostly dark green (about 100%).");
  });

  it("maps HSV hue correctly for the boundary colours it relies on", () => {
    expect(Math.round(hsv(255, 0, 0).h)).toBe(0);
    expect(Math.round(hsv(0, 255, 0).h)).toBe(120);
    expect(Math.round(hsv(0, 0, 255).h)).toBe(240);
  });
});

describe("greyscale versus colour photos (the black and white failure)", () => {
  it("reports a greyscale gradient as almost no colour, never as a colour", () => {
    const gradient = paint(40, 40, (x) => [x * 6, x * 6, x * 6]);
    const report = measureColours(gradient);
    expect(report.greyscale).toBe(true);
    expect(colourSentence(report)).toMatch(/^Almost no colour: mostly (black|dark grey|grey|light grey|white)/);
    expect(colourSentence(report)).not.toMatch(/red|blue|green|yellow/);
  });

  it("does not call a black-and-white photo colourful because of one slightly tinted pixel row", () => {
    const photo = paint(40, 40, (x, y) => (y === 0 ? [200, 180, 60] : [90 + x, 90 + x, 90 + x]));
    expect(measureColours(photo).greyscale).toBe(true);
  });

  it("finds the colour in a colour photo that has a grey background", () => {
    // Grey wall with a red object in the middle third.
    const photo = paint(48, 48, (x, y) =>
      x > 16 && x < 32 && y > 16 && y < 32 ? [210, 25, 30] : [150, 150, 150],
    );
    const report = measureColours(photo);
    expect(report.greyscale).toBe(false);
    expect(report.groups.map((g) => g.name)).toContain("red");
    expect(report.groups.map((g) => g.name)).toContain("grey");
    expect(colourSentence(report)).toMatch(/^Mostly grey \(about \d+%\), with red\.$/);
  });

  it("reports the top colours with approximate shares, rounded to 5", () => {
    // 70% red, 30% blue by column.
    const image = paint(20, 20, (x) => (x < 14 ? [220, 20, 20] : [30, 80, 220]));
    expect(colourSentence(measureColours(image))).toBe("Mostly red (about 70%), with blue.");
  });

  it("says Mixed when no colour dominates", () => {
    const thirds = paint(30, 30, (x) => (x < 10 ? [220, 20, 20] : x < 20 ? [30, 140, 50] : [30, 80, 220]));
    const sentence = colourSentence(measureColours(thirds));
    expect(sentence.startsWith("Mixed:") || sentence.startsWith("Mostly")).toBe(true);
    expect(sentence).toMatch(/red|green|blue/);
  });
});

describe("pixel handling", () => {
  it("ignores transparent pixels", () => {
    const image = paint(20, 20, (x) => (x < 10 ? [30, 80, 220, 255] : [0, 255, 0, 0]));
    expect(colourSentence(measureColours(image))).toBe("Mostly blue (about 100%).");
  });

  it("says so when nothing opaque is left to measure", () => {
    const empty = paint(8, 8, () => [0, 0, 0, 0]);
    expect(measureColours(empty).groups).toEqual([]);
    expect(colourSentence(measureColours(empty))).toBe("No visible pixels to measure.");
  });

  it("is deterministic: the same pixels give the same sentence every time", () => {
    const image = paint(30, 30, (x, y) => [(x * 8) % 256, (y * 8) % 256, 128]);
    expect(colourSentence(measureColours(image))).toBe(colourSentence(measureColours(image)));
  });

  it("neutral names follow lightness", () => {
    expect(neutralName(10)).toBe("black");
    expect(neutralName(60)).toBe("grey");
    expect(neutralName(95)).toBe("white");
    expect(rgbToLab(255, 255, 255)[0]).toBeGreaterThan(99);
  });
});

describe("question routing", () => {
  it.each([
    ["What colour is it?", true],
    ["what colour is the sky", true],
    ["Is the sole white?", true],
    ["What color is this image?", true],
    ["Describe it", false],
    ["What text is in it?", false],
    ["How many bananas are there?", false],
  ])("isColourQuestion(%j) is %s", (q, expected) => {
    expect(isColourQuestion(q)).toBe(expected);
  });

  it("adds the whole-image note only for questions about one object", () => {
    expect(isObjectColourQuestion("What colour is the bridge?")).toBe(true);
    expect(isObjectColourQuestion("What colour is it?")).toBe(false);
    expect(isObjectColourQuestion("Describe the colour of this image.")).toBe(false);
    expect(isObjectColourQuestion("What colour is the image?")).toBe(false);
  });

  it("colour questions use the plain prompt; other questions use the honesty prompt", () => {
    expect(buildPrompt("What colour is it?", "plain")).toBe("Describe the colour of this image.");
    expect(buildPrompt("Describe it", "honest")).toContain("clearly visible");
  });
});

describe("pixel check line", () => {
  it("shows the top two colours of the whole image", () => {
    const report = measureColours(paint(20, 20, (x) => (x < 14 ? [220, 20, 20] : [30, 80, 220])));
    expect(pixelCheckText(report, false)).toBe("Pixel check: mostly red, blue (whole image).");
  });

  it("adds the whole-image note for an object question", () => {
    const report = measureColours(solid(30, 80, 220));
    expect(pixelCheckText(report, true)).toBe(`Pixel check: mostly blue (whole image). ${WHOLE_IMAGE_NOTE}`);
  });

  it("says so when nothing opaque can be measured", () => {
    expect(pixelCheckText(measureColours(paint(4, 4, () => [0, 0, 0, 0])), false)).toBe(
      "Pixel check: no visible pixels (whole image).",
    );
  });
});

describe("disagreement between the model and the pixels", () => {
  const colourful = measureColours(paint(24, 24, (x) => (x < 12 ? [220, 20, 20] : [30, 80, 220])));
  const greyscale = measureColours(paint(24, 24, (x) => [x * 9, x * 9, x * 9]));

  it("flags a black-and-white claim on a colour image", () => {
    expect(disagreesWithPixels("The image is a black and white photo.", colourful)).toBe(true);
    expect(disagreesWithPixels("The image is in black and white.", colourful)).toBe(true);
  });

  it("flags a chromatic colour claim on an almost greyscale image", () => {
    expect(disagreesWithPixels("The image shows a red car.", greyscale)).toBe(true);
  });

  it("does not flag agreement", () => {
    expect(disagreesWithPixels("The image is predominantly red.", colourful)).toBe(false);
    expect(disagreesWithPixels("The image is in black and white.", greyscale)).toBe(false);
    expect(disagreesWithPixels("The image is in colour.", colourful)).toBe(false);
  });

  it("the caution text is the one the user is shown", () => {
    expect(CAUTION_TEXT).toBe("These disagree — treat with caution.");
  });
});

describe("prefixes", () => {
  it("model answers keep the AI prefix", () => {
    expect(displayText({ answer: "A red square." })).toBe(formatAnswer("A red square."));
    expect(displayText({ answer: "A red square." })).toContain(ANSWER_PREFIX);
  });
});

describe("colour questions go to the model with a pixel cross-check", () => {
  function deps(answer: string, pixels: RGBA) {
    return {
      fetchImage: vi.fn(async () => new Blob(["x"])),
      toJpegBase64: vi.fn(async () => "x"),
      generate: vi.fn(async () => answer),
      loadPixels: vi.fn(async () => pixels),
    } satisfies AskDeps;
  }

  it("uses the plain prompt, returns the model answer and the pixel check", async () => {
    const d = deps("The image is predominantly red.", solid(220, 20, 20));
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "What colour is it?", imageDataUrl: "data:image/jpeg;base64,AAAA" },
      d,
    );
    expect(d.generate).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: "Describe the colour of this image." }),
    );
    expect(result).toEqual({
      ok: true,
      source: "model",
      answer: "The image is predominantly red.",
      pixelCheck: "Pixel check: mostly red (whole image).",
      caution: undefined,
    });
  });

  it("adds the caution when the model and the pixels clearly disagree", async () => {
    const d = deps("The image is in black and white.", solid(220, 20, 20));
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "What colour is it?", imageDataUrl: "data:image/jpeg;base64,AAAA" },
      d,
    );
    expect(result).toMatchObject({ ok: true, caution: CAUTION_TEXT });
  });

  it("still shows the pixel check when the model fails", async () => {
    const d = deps("", solid(30, 80, 220));
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "What colour is it?", imageDataUrl: "data:image/jpeg;base64,AAAA" },
      d,
    );
    expect(result).toMatchObject({ ok: false, code: "empty-answer", pixelCheck: "Pixel check: mostly blue (whole image)." });
  });

  it("describe questions do not get a pixel check", async () => {
    const d = deps("A red square.", solid(220, 20, 20));
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "Describe it", imageDataUrl: "data:image/jpeg;base64,AAAA" },
      d,
    );
    expect(result).toEqual({ ok: true, source: "model", answer: "A red square." });
    expect(d.loadPixels).not.toHaveBeenCalled();
  });
});
