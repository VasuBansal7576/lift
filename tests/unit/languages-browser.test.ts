import { checkPageRepairLanguages } from "../../fixer/languages/patch-gate.ts";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { chromium, type Browser } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../../fixer/config.ts";
import { collect } from "../../fixer/scan.ts";
import { writeSpec } from "../../fixer/writer.ts";
import { installRuntime, applyRuntime } from "../../fixer/runtime.ts";
import { baseLanguage } from "../../fixer/languages/core.ts";
import type { ScanSnapshot } from "../../fixer/types.ts";
let browser: Browser;
const c = loadConfig();
c.gemini.enabled = false;
c.vision.local.enabled = false;
c.ocr.enabled = false;
c.ocr.maxImages = 0;
c.rules = {
  ...c.rules,
  contrast: false,
  focus: false,
  targets: false,
  keyboard: false,
};
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
const hi =
  "यह भारत के नागरिकों के लिए जानकारी और सहायता की वेबसाइट है। यहाँ आप हमारी सेवाओं और सभी सुविधाओं के बारे में पूरी जानकारी प्राप्त कर सकते हैं। कृपया आवेदन करने से पहले सभी निर्देश और आवश्यक दस्तावेज ध्यान से पढ़ें।";
const ar =
  "هذا الموقع يقدم المعلومات والخدمات لجميع المواطنين. يمكنك هنا الحصول على معلومات كاملة حول الخدمات والمساعدات المتاحة. يرجى قراءة جميع التعليمات والمستندات المطلوبة بعناية قبل تقديم الطلب. نحن نعمل على تحسين جودة الخدمات للجميع.";
async function fixture(markup: string, run: (page: any) => Promise<void>) {
  const context = await browser.newContext({ bypassCSP: true });
  try {
    await installRuntime(context);
    await context.route("https://language.fixture/", (r) =>
      r.fulfill({ contentType: "text/html; charset=utf-8", body: markup }),
    );
    const page = await context.newPage();
    await page.goto("https://language.fixture/");
    await run(page);
  } finally {
    await context.close();
  }
}
describe("language metadata and output fences in Chromium (synthetic fixtures)", () => {
  it("repairs a wrong English declaration on Hindi and preserves source text", async () => {
    const cache = mkdtempSync(join(tmpdir(), "lift-language-"));
    try {
      await fixture(
        `<html lang="en"><title>भाषा</title><main><h1>जानकारी</h1><p>${hi}</p><input placeholder="आपका पूरा नाम"></main></html>`,
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {},
            tree: "",
          } as ScanSnapshot;
          expect(baseLanguage(scan.language?.language)).toBe("hi");
          const result = await writeSpec(page, scan, c, cache);
          expect(
            result.spec.ops.some(
              (o) =>
                o.op === "setAttribute" &&
                o.selector === "html" &&
                o.name === "lang" &&
                baseLanguage(o.value) === "hi",
            ),
          ).toBe(true);
          expect((await applyRuntime(page, result.spec)).ok).toBe(true);
          const after = await collect(page, c);
          expect(baseLanguage(after.lang)).toBe("hi");
          expect(await page.locator("p").innerText()).toBe(hi);
          const beforeKeys = new Set(
            scan.findings.filter((f) => f.source === "axe").map((f) => f.rule),
          );
          expect(
            after.findings.filter(
              (f) => f.source === "axe" && !beforeKeys.has(f.rule),
            ),
          ).toEqual([]);
        },
      );
    } finally {
      rmSync(cache, { recursive: true, force: true });
    }
  });
  it("repairs missing Arabic language, keeps RTL and refuses an English image filename fallback", async () => {
    const cache = mkdtempSync(join(tmpdir(), "lift-language-"));
    try {
      await fixture(
        `<html dir="rtl"><title>معلومات</title><main><h1>خدمات المواطنين</h1><p>${ar}</p><input placeholder="الاسم الكامل"><img src="/blue-cotton-shirt.png" width="100" height="100"></main></html>`,
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {},
            tree: "",
          } as ScanSnapshot;
          const result = await writeSpec(page, scan, c, cache);
          expect(baseLanguage(scan.language?.language)).toBe("ar");
          expect(scan.elements.every(e => e.langIsDocument)).toBe(true);
          expect(
            await checkPageRepairLanguages(page, {
              id: "wrong-language-evolution",
              version: 0,
              ops: [
                {
                  op: "setAttribute",
                  selector: "html",
                  name: "lang",
                  value: "en",
                },
              ],
            }),
          ).toContain(
            "language:html: metadata change is unsupported by high-confidence text evidence",
          );
          expect(
            result.spec.ops.some(
              (o) => o.op === "setAttribute" && o.name === "alt" && o.value,
            ),
          ).toBe(false);
          expect(
            result.pending.some((p) => /language|description/.test(p)),
          ).toBe(true);
          expect((await applyRuntime(page, result.spec)).ok).toBe(true);
          expect(await page.locator("html").getAttribute("dir")).toBe("rtl");
          expect(
            baseLanguage(await page.locator("html").getAttribute("lang")),
          ).toBe("ar");
          expect(await page.locator("input").getAttribute("aria-label")).toBe(
            "الاسم الكامل",
          );
        },
      );
    } finally {
      rmSync(cache, { recursive: true, force: true });
    }
  });
  it("allows only language metadata on a form control while preserving other host guards", async () => {
    await fixture(
      '<html lang="en"><main><h1>Languages</h1><form><input id="field"><p id="foreign">مرحبا بالعالم</p></form></main></html>',
      async (page) => {
        expect(
          (
            await applyRuntime(page, {
              id: "lang-metadata",
              version: 0,
              ops: [
                {
                  op: "setAttribute",
                  selector: "#field",
                  name: "lang",
                  value: "ar",
                },
                {
                  op: "setAttribute",
                  selector: "#foreign",
                  name: "lang",
                  value: "ar",
                },
              ],
            })
          ).ok,
        ).toBe(true);
        expect(
          (
            await applyRuntime(page, {
              id: "unsafe",
              version: 0,
              ops: [
                {
                  op: "setAttribute",
                  selector: "#field",
                  name: "lang",
                  value: "javascript:bad",
                },
              ],
            })
          ).ok,
        ).toBe(false);
        expect(
          (
            await applyRuntime(page, {
              id: "not-metadata",
              version: 0,
              ops: [{ op: "setText", selector: "#field", text: "changed" }],
            })
          ).ok,
        ).toBe(false);
      },
    );
  });
});
