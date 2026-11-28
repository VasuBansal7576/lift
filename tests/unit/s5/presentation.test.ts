import { afterAll, beforeAll, expect, it } from "vitest";
import { chromium, type Browser } from "@playwright/test";
import { build } from "esbuild";
let browser: Browser, code: string;
beforeAll(async () => {
  const built = await build({
    entryPoints: ["passport/presentation.ts"],
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    globalName: "PassportPresentation",
  });
  code = built.outputFiles[0].text;
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
it("overrides important px styles and open shadow roots without compounding, restores author priorities", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  try {
    await page.setContent(
      '<!doctype html><html><body><p style="font-size:18px!important;line-height:19px!important;letter-spacing:0!important;word-spacing:0!important;margin-bottom:0!important">Readable words with an <a href="#x" style="display:inline!important;min-height:2px!important;min-width:2px!important">inline link</a>.</p><div id="shadow"></div></body></html>',
    );
    await page.evaluate(() => {
      const root = document
        .getElementById("shadow")!
        .attachShadow({ mode: "open" });
      root.innerHTML =
        '<p style="font-size:19px!important">Open shadow text and <a href="#x">link</a></p>';
    });
    await page.addScriptTag({ content: code });
    const values = await page.evaluate(() => {
      const p = document.querySelector("p")!,
        original = p.style.cssText;
      const transaction = (
        window as any
      ).PassportPresentation.applyPresentation(document, {
        largerText: true,
        readingSupport: true,
        largerTargets: true,
        focusBoost: true,
      });
      const text = getComputedStyle(p),
        link = document.querySelector("a")!,
        r = link.getBoundingClientRect(),
        shadow = getComputedStyle(
          document.getElementById("shadow")!.shadowRoot!.querySelector("p")!,
        );
      const after = {
        font: parseFloat(text.fontSize),
        letter: parseFloat(text.letterSpacing),
        word: parseFloat(text.wordSpacing),
        line: parseFloat(text.lineHeight),
        paragraph: parseFloat(text.marginBottom),
        target: [r.width, r.height],
        shadowFont: parseFloat(shadow.fontSize),
      };
      transaction.undo();
      return {
        after,
        restored: p.style.cssText === original,
        priority: p.style.getPropertyPriority("font-size"),
      };
    });
    expect(values.after.font).toBe(22.5);
    expect(values.after.shadowFont).toBe(23.75);
    expect(values.after.letter).toBeGreaterThanOrEqual(2.7);
    expect(values.after.word).toBeGreaterThanOrEqual(3.6);
    expect(values.after.line).toBeGreaterThanOrEqual(33.75);
    expect(values.after.paragraph).toBeGreaterThanOrEqual(45);
    expect(values.after.target.every((n) => n >= 44)).toBe(true);
    expect(values.restored).toBe(true);
    expect(values.priority).toBe("important");
  } finally {
    await page.close();
  }
});
it("pauses actual WAAPI motion and autoplay MediaStream playback and reverses both", async () => {
  const page = await browser.newPage();
  try {
    await page.setContent(
      '<!doctype html><html><body><p>Moving text</p><video autoplay muted width="200" height="100"></video></body></html>',
    );
    await page.addScriptTag({ content: code });
    const result = await page.evaluate(async () => {
      const animation = document
        .querySelector("p")!
        .animate([{ opacity: 1 }, { opacity: 0.3 }], {
          duration: 1000,
          iterations: Infinity,
        });
      const video = document.querySelector("video")!,
        canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 100;
      const ctx=canvas.getContext("2d")!;ctx.fillStyle="blue";ctx.fillRect(0,0,100,100);
      const stream = canvas.captureStream(5);
      video.srcObject = stream;
      const playing=video.play();
      setTimeout(()=>{ctx.fillStyle="red";ctx.fillRect(0,0,100,100);},50);
      await playing;
      const before = { animation: animation.playState, playing: !video.paused };
      const transaction = (
        window as any
      ).PassportPresentation.applyPresentation(document, {
        reducedMotion: true,
      });
      const after = {
        animation: animation.playState,
        paused: video.paused,
        autoplay: video.autoplay,
      };
      transaction.undo();
      await video.play();
      const restored = {
        animation: animation.playState,
        playing: !video.paused,
        autoplay: video.autoplay,
      };
      stream.getTracks().forEach((t) => t.stop());
      animation.cancel();
      return { before, after, restored };
    });
    expect(result.before).toEqual({ animation: "running", playing: true });
    expect(result.after).toEqual({
      animation: "paused",
      paused: true,
      autoplay: false,
    });
    expect(result.restored).toEqual({
      animation: "running",
      playing: true,
      autoplay: true,
    });
  } finally {
    await page.close();
  }
}, 10000);
