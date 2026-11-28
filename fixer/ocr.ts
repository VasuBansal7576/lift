import { spawnSync } from "node:child_process";
import { loadavg } from "node:os";
import type { Page } from "@playwright/test";
import type { ElementEvidence, FixerConfig } from "./types.ts";
let lastRead = 0;
// Optional free fallback for text-only functional image links. Never guesses photo/object descriptions.
export async function readImageText(
  page: Page,
  e: ElementEvidence,
  c: FixerConfig,
  qualityOnly = false,
): Promise<string | null> {
  if (
    !c.ocr.enabled ||
    (!qualityOnly && !e.href) ||
    e.width > (qualityOnly ? 1600 : c.ocr.maxWidth) ||
    e.height > (qualityOnly ? 1200 : c.ocr.maxHeight) ||
    loadavg()[0] > 8
  )
    return null;
  await page.waitForTimeout(
    Math.max(0, c.ocr.intervalMs - (Date.now() - lastRead)),
  );
  lastRead = Date.now();
  const png = await page
    .locator(e.selector)
    .screenshot({ type: "png", timeout: c.ocr.timeoutMs })
    .catch(() => null);
  if (!png) return null;
  const result = spawnSync(
    "tesseract",
    ["stdin", "stdout", "--psm", "11", "tsv"],
    {
      input: png,
      encoding: "utf8",
      timeout: c.ocr.timeoutMs,
      maxBuffer: 256000,
      env: {
        PATH: process.env.PATH,
        LANG: "en_US.UTF-8",
        OMP_THREAD_LIMIT: "1",
        OMP_NUM_THREADS: "1",
      },
    },
  );
  if (result.status !== 0) return null;
  if (qualityOnly) {
    const words = result.stdout
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split("\t"))
      .filter(
        (row) =>
          row[0] === "5" &&
          Number(row[10]) >= c.ocr.minConfidence &&
          row[11]?.trim(),
      )
      .map((row) => row[11].trim());
    return words.length ? words.slice(0, 30).join(" ") : null;
  }
  const rows = result.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split("\t"))
    .filter(
      (row) =>
        row[0] === "5" &&
        Number(row[10]) >= c.ocr.minConfidence &&
        row[11]?.trim(),
    );
  if (
    !rows.length ||
    rows.length > c.ocr.maxWords ||
    rows.some((row) => Number(row[10]) < c.ocr.minConfidence)
  )
    return null;
  const text = rows
    .map((r) => r[11].trim())
    .join(" ")
    .trim();
  const tokens = text.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  return tokens.some(
    (t) => t.length >= 3 && !c.altQualityPolicy.genericWords.includes(t),
  ) && text.length <= 120
    ? text
    : null;
}
