import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
const out = "tests/fixtures/s5-passport";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  for (const [name, url] of [
    ["python", "https://www.python.org/"],
    ["w3c", "https://www.w3.org/"],
  ]) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      serviceWorkers: "block",
    });
    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      const styles = await page.evaluate(() =>
        [...document.styleSheets].map((sheet) => {
          try {
            return {
              href: sheet.href,
              css: [...sheet.cssRules].map((r) => r.cssText).join("\n"),
            };
          } catch {
            return { href: sheet.href, css: null };
          }
        }),
      );
      const css: string[] = [];
      for (const sheet of styles) {
        if (sheet.css !== null) css.push(sheet.css);
        else if (sheet.href) {
          const response = await context.request.get(sheet.href);
          if (!response.ok())
            throw new Error("Cannot capture actual author stylesheet");
          css.push(await response.text());
        }
      }
      // Saved public DOM + author CSS, not a handmade approximation. Scripts are removed for deterministic offline replay.
      const html = await page.evaluate((css) => {
        const clone = document.documentElement.cloneNode(true) as HTMLElement;
        clone
          .querySelectorAll('script,link[rel="stylesheet"],style,iframe')
          .forEach((e) => e.remove());
        clone.querySelectorAll("*").forEach((e) => {
          for (const a of [...e.attributes])
            if (a.name.startsWith("on")) e.removeAttribute(a.name);
        });
        const style = document.createElement("style");
        style.textContent = css.join("\n");
        clone.querySelector("head")!.append(style);
        return "<!doctype html>\n" + clone.outerHTML;
      }, css);
      writeFileSync(`${out}/${name}.html.gz`, gzipSync(html));
      writeFileSync(
        `${out}/${name}.json`,
        JSON.stringify(
          {
            sourceUrl: url,
            storage:
              "Lossless gzip; SHA256 is of the decompressed original HTML.",
            capturedAt: new Date().toISOString(),
            viewport: { width: 1280, height: 900 },
            htmlSha256: createHash("sha256").update(html).digest("hex"),
            method:
              "Actual public rendered DOM plus author CSS; scripts/frames removed. Replay blocks network. No Passport or fixture-specific author style changes.",
          },
          null,
          2,
        ),
      );
      console.log(
        JSON.stringify({ name, bytes: html.length, sheets: css.length }),
      );
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
