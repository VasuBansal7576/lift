import { pauseCarousels } from "../../fixer/stability.ts";
import { newViolations } from "../../fixer/evaluate.ts";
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
async function fixture(markup: string, run: (page: any) => Promise<void>, url = "https://language.fixture/") {
  const context = await browser.newContext({ bypassCSP: true });
  try {
    await installRuntime(context);
    await context.route(url, (r) =>
      r.fulfill({ contentType: "text/html; charset=utf-8", body: markup }),
    );
    const page = await context.newPage();
    await page.goto(url);
    await run(page);
  } finally {
    await context.close();
  }
}
describe("language metadata and output fences in Chromium (synthetic fixtures)", () => {
  it("collects real node identities on ordinary insecure HTTP origins too", async () => {
    await fixture('<html><title>HTTP audit</title><main><h1>English public page</h1><p>Read the information about our services and contact our support team for help.</p></main></html>',async page=>{
      expect(await page.evaluate(()=>location.protocol)).toBe("http:");
      const scan=await collect(page,c);expect(scan.findings.some(f=>f.rule==="html-has-lang"&&f.nodeKey)).toBe(true);
    },"http://language.fixture/");
  });

  it("pauses documented Bootstrap carousel instances even without a data-ride attribute", async () => {
    await fixture(
      '<html lang="en"><main><h1>Carousel capture control</h1><div class="carousel">Existing carousel</div></main></html>',
      async (page) => {
        await page.evaluate(() => {
          (window as any).paused = 0;
          (window as any).bootstrap = {
            Carousel: {
              getInstance: (el: Element) =>
                el.classList.contains("carousel")
                  ? {
                      pause: () => {
                        (window as any).paused++;
                      },
                    }
                  : null,
            },
          };
        });
        expect(await pauseCarousels(page)).toBe(1);
        expect(await page.evaluate(() => (window as any).paused)).toBe(1);
      },
    );
  });

  it("retains English rule-derived URL/filename names without permitting them on Arabic", async () => {
    const cache = mkdtempSync(join(tmpdir(), "lift-english-rule-"));
    try {
      await fixture(
        `<html lang="en"><title>Local information</title><main><h1>Local information</h1><p>This website provides information about local services, public transport and events. Read the latest updates from our community and contact our service team for help.</p><img src="/top_weather.gif"><a href="/news"></a></main></html>`,
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {},
            tree: "",
          } as ScanSnapshot;
          const result = await writeSpec(page, scan, c, cache);
          expect(
            result.spec.ops.some(
              (o) =>
                o.op === "setAttribute" &&
                o.name === "alt" &&
                o.value === "weather",
            ),
          ).toBe(true);
          expect(
            result.spec.ops.some(
              (o) =>
                o.op === "setAttribute" &&
                o.name === "aria-label" &&
                o.value === "news",
            ),
          ).toBe(true);
        },
      );
    } finally {
      rmSync(cache, { recursive: true, force: true });
    }
  });

  it("counts actual axe rule/node changes rather than lang-dependent selector spelling", async () => {
    await fixture(
      `<html lang="en"><title>Node identity regression</title><style>p:first-of-type{color:#aaa;background:#fff}</style><main><h1>Information</h1><p>This existing paragraph has low contrast and remains unchanged.</p><p>This second paragraph provides ordinary readable information.</p></main></html>`,
      async (page) => {
        const before = await collect(page, c);
        await page
          .locator("p")
          .first()
          .evaluate((el: Element) => el.setAttribute("lang", "en-Latn"));
        const after = await collect(page, c);
        expect(newViolations(before.findings, after.findings)).toBe(0);
        expect(
          before.findings.find((f) => f.rule === "color-contrast")?.selector,
        ).not.toBe(
          after.findings.find((f) => f.rule === "color-contrast")?.selector,
        );
        expect(
          before.findings.find((f) => f.rule === "color-contrast")?.nodeKey,
        ).toBe(
          after.findings.find((f) => f.rule === "color-contrast")?.nodeKey,
        );
        await page
          .locator("p")
          .first()
          .evaluate((el: Element) =>
            el.setAttribute("lang", "invalid_language"),
          );
        const invalid = await collect(page, c);
        expect(invalid.findings.some((f) => f.rule === "valid-lang")).toBe(
          true,
        );
        expect(newViolations(after.findings, invalid.findings)).toBeGreaterThan(
          0,
        );
        await page
          .locator("p")
          .first()
          .evaluate((el: Element) => el.replaceWith(el.cloneNode(true)));
        const replacement = await collect(page, c);
        expect(
          newViolations(invalid.findings, replacement.findings),
        ).toBeGreaterThan(0);
      },
    );
  });
  it("keeps English navigation names on a Hindi-majority bilingual page", async () => {
    const cache = mkdtempSync(join(tmpdir(), "lift-language-mixed-"));
    try {
      await fixture(
        `<html lang="hi"><title>नागरिक सेवाएँ</title><header><nav>Services and information for citizens. Contact our support team and read the accessibility statement.<a href="/statement">Accessibility statement</a><a href="/statement"></a></nav></header><main><h1>नागरिक सेवाएँ</h1><p>${hi.repeat(4)}</p></main></html>`,
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {},
            tree: "",
          } as ScanSnapshot;
          const result = await writeSpec(page, scan, c, cache);
          expect(
            result.spec.ops.some(
              (o) =>
                o.op === "setAttribute" &&
                o.name === "aria-label" &&
                o.value === "Accessibility statement",
            ),
          ).toBe(true);
          expect((await applyRuntime(page, result.spec)).ok).toBe(true);
          expect(await page.locator("a").last().getAttribute("lang")).toMatch(
            /^en/,
          );
          const after = await collect(page, c);
          expect(newViolations(scan.findings, after.findings)).toBe(0);
        },
      );
    } finally {
      rmSync(cache, { recursive: true, force: true });
    }
  });

  it("identifies an English form from author control text when visible prose is sparse", async () => {
    const cache = mkdtempSync(join(tmpdir(), "lift-language-sparse-"));
    const fields = [
      "First name",
      "Last name",
      "Email address",
      "Phone number",
      "Street address",
      "Postal code",
      "City",
      "Country",
      "Company",
      "Your message",
    ];
    try {
      await fixture(
        `<html><title>Contact our service team</title><main><h1>Contact us</h1>${fields.map((f, i) => `<input id="contact${i}" placeholder="${f}">`).join("")}<img src="/blue-cotton-shirt.png"><img src="/red-wool-scarf.png"></main></html>`,
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {},
            tree: "",
          } as ScanSnapshot;
          const result = await writeSpec(page, scan, c, cache);
          expect(
            result.spec.ops.filter(
              (o) => o.op === "setAttribute" && o.name === "aria-label",
            ),
          ).toHaveLength(10);
          expect(
            result.spec.ops.filter(
              (o) => o.op === "setAttribute" && o.name === "alt" && o.value,
            ),
          ).toHaveLength(2);
          expect(
            result.spec.ops.some(
              (o) =>
                o.op === "setAttribute" &&
                o.selector === "html" &&
                o.name === "lang" &&
                baseLanguage(o.value) === "en",
            ),
          ).toBe(true);
        },
      );
    } finally {
      rmSync(cache, { recursive: true, force: true });
    }
  });

  it("does not lose English form/image repairs when document language is absent", async () => {
    const cache = mkdtempSync(join(tmpdir(), "lift-language-english-"));
    const fields = [
      "First name",
      "Last name",
      "Email address",
      "Phone number",
      "Street address",
      "Postal code",
      "City",
      "Country",
      "Company",
      "Your message",
    ];
    try {
      await fixture(
        `<html><title>Contact our service team</title><main><h1>Contact us</h1><p>Use this form to contact our customer service team. We can help you find information about products, deliveries and returns. Please enter your contact details and your question below.</p>${fields.map((f, i) => `<input id="field${i}" placeholder="${f}">`).join("")}<img src="/blue-cotton-shirt.png"><img src="/red-wool-scarf.png"></main></html>`,
        async (page) => {
          const scan = {
            ...(await collect(page, c)),
            tasks: {},
            tree: "",
          } as ScanSnapshot;
          const result = await writeSpec(page, scan, c, cache);
          expect(
            result.spec.ops.filter(
              (o) => o.op === "setAttribute" && o.name === "aria-label",
            ),
          ).toHaveLength(10);
          expect(
            result.spec.ops.filter(
              (o) => o.op === "setAttribute" && o.name === "alt" && o.value,
            ),
          ).toHaveLength(2);
          expect(
            result.spec.ops.some(
              (o) =>
                o.op === "setAttribute" &&
                o.selector === "html" &&
                o.name === "lang" &&
                baseLanguage(o.value) === "en",
            ),
          ).toBe(true);
          expect((await applyRuntime(page, result.spec)).ok).toBe(true);
          const after = await collect(page, c);
          expect(
            after.findings.filter(
              (f) =>
                f.rule === "html-has-lang" ||
                f.rule === "html-lang-valid" ||
                f.rule === "valid-lang",
            ),
          ).toEqual([]);
        },
      );
    } finally {
      rmSync(cache, { recursive: true, force: true });
    }
  });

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
          expect(scan.elements.every((e) => e.langIsDocument)).toBe(true);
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
