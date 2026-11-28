import { afterAll, beforeAll, expect, it } from "vitest";
import { chromium, type BrowserContext } from "@playwright/test";
import { build } from "esbuild";
import { createServer, type Server } from "node:http";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { contrastRatio, cssColorToRgb } from "../../../runtime/css-typed.js";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
let context: BrowserContext, server: Server, dir: string, origin: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "passport-snapshots-"));
  cpSync("passport", join(dir, "extension"), { recursive: true });
  await build({
    entryPoints: [
      "passport/content.ts",
      "passport/popup.ts",
      "passport/bridge.ts",
    ],
    outdir: join(dir, "extension"),
    bundle: true,
    platform: "browser",
    format: "iife",
    logLevel: "silent",
  });
  server = createServer((req, res) => {
    const name = req.url?.slice(1);
    if (!["python", "w3c"].includes(name || "")) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "text/html");
    res.end(
      gunzipSync(readFileSync(`tests/fixtures/s5-passport/${name}.html.gz`)),
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as any).port}`;
  context = await chromium.launchPersistentContext(join(dir, "profile"), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 900 },
    args: [
      `--load-extension=${join(dir, "extension")}`,
      `--disable-extensions-except=${join(dir, "extension")}`,
    ],
  });
  await context.addInitScript("globalThis.__name = fn => fn;");
  await context.route("**/*", (route) => {
    const url = route.request().url();
    return url.startsWith(origin + "/") || url.startsWith("chrome-extension://")
      ? route.continue()
      : route.abort();
  });
}, 20000);
afterAll(async () => {
  await context?.close();
  if (server) await new Promise<void>((r) => server.close(() => r()));
  if (dir) rmSync(dir, { recursive: true, force: true });
});
for (const name of ["python", "w3c"])
  it(`measurably enlarges and spaces the actual saved ${name} page, grows targets and restores original`, async () => {
    const snapshot = gunzipSync(
      readFileSync(`tests/fixtures/s5-passport/${name}.html.gz`),
    );
    const identity = JSON.parse(
      readFileSync(`tests/fixtures/s5-passport/${name}.json`, "utf8"),
    );
    expect(createHash("sha256").update(snapshot).digest("hex")).toBe(
      identity.htmlSha256,
    );
    expect(identity.sourceUrl).toMatch(/^https:\/\//);
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker"));
    await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.set({
        preferences: { enabled: false },
      }),
    );
    const page = await context.newPage();
    await page.goto(origin + "/" + name);
    const baseline = await page.evaluate(() => {
      const visible = (e: Element) => {
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden";
      };
      const paragraphs = [...document.querySelectorAll("p")].filter(
        (e) => visible(e) && (e.textContent || "").trim().length >= 40,
      );
      paragraphs.forEach((e, i) => e.setAttribute("data-s5-text", String(i)));
      return paragraphs.map((e) => {
        const s = getComputedStyle(e);
        return {
          font: parseFloat(s.fontSize),
          line: s.lineHeight,
          letter: s.letterSpacing,
          word: s.wordSpacing,
          paragraph: s.marginBottom,
          text: e.textContent?.slice(0, 50),
        };
      });
    });
    expect(baseline.length).toBeGreaterThan(3);
    await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.set({
        preferences: {
          enabled: true,
          largerText: true,
          readingSupport: true,
          largerTargets: true,
          focusBoost: true,
          reducedMotion: true,
        },
      }),
    );
    // Existing version needs reload; markers are reselected by the identical snapshot order.
    await page.reload();
    await page.waitForTimeout(2000);
    const actual = await page.evaluate(() => {
      const visible = (e: Element) => {
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden";
      };
      const paragraphs = [...document.querySelectorAll("p")].filter(
        (e) =>
          !e.closest("[data-lift-l3-ui]") &&
          visible(e) &&
          (e.textContent || "").trim().length >= 40,
      );
      const text = paragraphs.map((e) => {
        const s = getComputedStyle(e);
        return {
          font: parseFloat(s.fontSize),
          line: parseFloat(s.lineHeight),
          letter: parseFloat(s.letterSpacing) || 0,
          word: parseFloat(s.wordSpacing) || 0,
          paragraph: parseFloat(s.marginBottom) || 0,
        };
      });
      const targets = [
        ...document.querySelectorAll(
          "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button]",
        ),
      ]
        .filter((e) => !e.closest("[data-lift-l3-ui]") && visible(e))
        .map((e) => {
          const r = e.getBoundingClientRect();
          return {
            width: r.width,
            height: r.height,
            name: (e.textContent || e.getAttribute("aria-label") || e.localName)
              .trim()
              .slice(0, 40),
          };
        });
      return {
        text,
        targets,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    console.log(
      name,
      JSON.stringify({
        firstBefore: baseline[0],
        firstAfter: actual.text[0],
        smallTargets: actual.targets
          .filter((t) => t.width < 43.9 || t.height < 43.9)
          .slice(0, 4),
        overflow: actual.overflow,
      }),
    );
    expect(actual.text.length).toBe(baseline.length);
    for (let i = 0; i < baseline.length; i++) {
      expect(actual.text[i].font / baseline[i].font).toBeGreaterThanOrEqual(
        1.249,
      );
      expect(actual.text[i].line / actual.text[i].font).toBeGreaterThanOrEqual(
        1.499,
      );
      expect(
        actual.text[i].letter / actual.text[i].font,
      ).toBeGreaterThanOrEqual(0.1199);
      expect(actual.text[i].word / actual.text[i].font).toBeGreaterThanOrEqual(
        0.1599,
      );
      expect(
        actual.text[i].paragraph / actual.text[i].font,
      ).toBeGreaterThanOrEqual(1.999);
    }
    expect(
      actual.targets.filter((t) => t.width < 43.9 || t.height < 43.9),
    ).toEqual([]);
    expect(actual.overflow).toBeLessThanOrEqual(1);
    const focus = await page.evaluate(() => {
      const el = [
        ...document.querySelectorAll<HTMLElement>("a[href],button,input"),
      ].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })!;
      el.focus();
      const s = getComputedStyle(el);
      return {
        width: parseFloat(s.outlineWidth),
        color: s.outlineColor,
        shadow: s.boxShadow,
      };
    });
    expect(focus.width).toBeGreaterThanOrEqual(2);
    expect(focus.color).toMatch(/rgb\((?:0, 0, 0|255, 255, 255)\)/);
    expect(
      contrastRatio(
        cssColorToRgb(focus.color)!,
        cssColorToRgb(focus.shadow.match(/rgba?\([^)]+\)/)![0])!,
      ),
    ).toBeGreaterThanOrEqual(3);
    expect(focus.shadow).toContain(
      focus.color === "rgb(0, 0, 0)" ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)",
    );
    await worker.evaluate(async () =>
      (globalThis as any).chrome.storage.local.set({
        preferences: { enabled: false },
      }),
    );
    await page
      .getByRole("button", { name: "Undo Passport for this page", exact: true })
      .waitFor({ state: "hidden" });
    const restored = await page.evaluate(() =>
      [...document.querySelectorAll("p")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            (e.textContent || "").trim().length >= 40
          );
        })
        .map((e) => {
          const s = getComputedStyle(e);
          return {
            font: parseFloat(s.fontSize),
            line: s.lineHeight,
            letter: s.letterSpacing,
            word: s.wordSpacing,
            paragraph: s.marginBottom,
            text: e.textContent?.slice(0, 50),
          };
        }),
    );
    expect(restored).toEqual(baseline);
    await page.close();
  }, 20000);
