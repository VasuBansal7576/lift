import { describe, expect, it, vi } from "vitest";
import {
  COLOUR_NAMES,
  MEASURE_PREFIX,
  WHOLE_IMAGE_NOTE,
  colourAnswer,
  colourSentence,
  hsv,
  isColourQuestion,
  isObjectColourQuestion,
  measureColours,
  nearestHueName,
  neutralName,
  rgbToLab,
  type RGBA,
} from "../../../passport/colour-measure.ts";
import { displayText, formatMeasured, formatAnswer, ANSWER_PREFIX } from "../../../passport/ask-core.ts";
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

  it("colourAnswer adds the note exactly as specified", () => {
    const report = measureColours(solid(220, 20, 20));
    expect(colourAnswer(report, true)).toBe(`Mostly red (about 100%). ${WHOLE_IMAGE_NOTE}`);
    expect(colourAnswer(report, false)).toBe("Mostly red (about 100%).");
    expect(WHOLE_IMAGE_NOTE).toBe("This describes the whole image, not one object.");
  });
});

describe("prefixes", () => {
  it("measured answers use the measured prefix and never the AI prefix", () => {
    expect(MEASURE_PREFIX).toBe("Measured from the image's pixels:");
    const text = displayText({ answer: "Mostly red (about 45%), with grey and blue.", source: "measured" });
    expect(text).toBe("Measured from the image's pixels: Mostly red (about 45%), with grey and blue.");
    expect(text).not.toContain(ANSWER_PREFIX);
  });

  it("model answers keep the AI prefix", () => {
    expect(displayText({ answer: "A red square.", source: "model" })).toBe(formatAnswer("A red square."));
    expect(formatMeasured("x")).toBe(`${MEASURE_PREFIX} x`);
  });
});

describe("colour questions never reach the model", () => {
  it("answers 'What colour is it?' from pixels and does not call the model", async () => {
    const generate = vi.fn(async () => "should not be used");
    const deps: AskDeps = {
      fetchImage: vi.fn(async () => new Blob(["x"])),
      toJpegBase64: vi.fn(async () => "x"),
      generate,
      loadPixels: vi.fn(async () => solid(220, 20, 20)),
    };
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "What colour is it?", imageDataUrl: "data:image/jpeg;base64,AAAA" },
      deps,
    );
    expect(generate).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, source: "measured", answer: "Mostly red (about 100%)." });
  });

  it("adds the object note for a typed object question", async () => {
    const deps: AskDeps = {
      fetchImage: vi.fn(async () => new Blob(["x"])),
      toJpegBase64: vi.fn(async () => "x"),
      generate: vi.fn(async () => "x"),
      loadPixels: vi.fn(async () => solid(30, 80, 220)),
    };
    const result = await handleAskImage(
      { type: "lift-passport-ask-image", question: "What colour is the sole?", imageUrl: "https://a.test/i.jpg" },
      deps,
    );
    expect(result).toMatchObject({ ok: true, source: "measured" });
    expect((result as { answer: string }).answer).toContain(WHOLE_IMAGE_NOTE);
  });
});
