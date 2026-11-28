import { describe, it, expect } from "vitest";
import { Window } from "happy-dom";
import { reachDigest, validateReach } from "../../runtime/reach-schema.js";
import { mountReach } from "../../runtime/reach-runtime.js";
import { wordErrorRate } from "../../fixer/reach/captions.ts";
import { readability } from "../../fixer/reach/model.ts";
async function sample() {
  const content = {
    version: 1,
    origin: "http://localhost",
    pathname: "/",
    search: "",
    blocks: [
      {
        selector: "main > p",
        original: "The original terms.",
        variants: { easy: "The terms.", hi: "मूल शर्तें।" },
      },
    ],
    captions: [],
  };
  return {
    ...content,
    gate: {
      passed: true,
      hindiReviewed: true,
      newViolations: 0,
      variants: ["easy", "hi", "original"],
      digest: await reachDigest(content),
    },
  };
}
describe("Reach integrity and safe reversal", () => {
  it("binds the gate to exact content and all variants", async () => {
    const r = await sample();
    expect(await validateReach(r)).toBe(true);
    r.blocks[0].variants.hi = "बदला";
    expect(await validateReach(r)).toBe(false);
  });
  it("requires a passed zero-regression gate and complete mode list", async () => {
    const r = await sample();
    r.gate.variants = ["original"];
    expect(await validateReach(r)).toBe(false);
    r.gate.variants = ["easy", "hi", "original"];
    r.gate.newViolations = 1;
    expect(await validateReach(r)).toBe(false);
  });
  it("refuses unreviewed Hindi even when automated checks pass", async () => {
    const r = await sample();
    r.gate.hindiReviewed = false;
    expect(await validateReach(r)).toBe(false);
  });
  it("restores original and leaves a later application update intact", async () => {
    const w = new Window({ url: "http://localhost/" });
    w.document.body.innerHTML =
      '<main><p lang="en">The original terms.</p></main>';
    const api = await mountReach(await sample(), w.document as any);
    expect(api).not.toBeNull();
    const select = w.document.querySelector("select")!;
    select.value = "hi";
    select.dispatchEvent(new w.Event("change"));
    expect(w.document.querySelector("main > p")!.textContent).toBe(
      "मूल शर्तें।",
    );
    api!.reset();
    expect(w.document.querySelector("main > p")!.textContent).toBe(
      "The original terms.",
    );
    select.value = "easy";
    select.dispatchEvent(new w.Event("change"));
    w.document.querySelector("main > p")!.textContent =
      "Live application update";
    api!.reset();
    expect(w.document.querySelector("main > p")!.textContent).toBe(
      "Live application update",
    );
    api!.destroy();
    await w.happyDOM.close();
  });
  it("fails open on changed source and interactive hosts", async () => {
    for (const markup of [
      "<main><p>Changed terms.</p></main>",
      '<main><p><a href="/">The original terms.</a></p></main>',
    ]) {
      const w = new Window({ url: "http://localhost/" });
      w.document.body.innerHTML = markup;
      expect(await mountReach(await sample(), w.document as any)).toBeNull();
      expect(w.document.querySelector("select")).toBeNull();
      await w.happyDOM.close();
    }
  });
  it("computes WER from edit distance and reports approximate readability", () => {
    expect(wordErrorRate("one two three", "one four three").wer).toBeCloseTo(
      1 / 3,
    );
    expect(wordErrorRate("Hello, shop!", "hello shop").wer).toBe(0);
    expect(readability("Use short words. Read this.").sentences).toBe(2);
  });
});
