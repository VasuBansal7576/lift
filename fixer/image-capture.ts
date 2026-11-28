import type { Page } from "@playwright/test";
import { PNG } from "pngjs";
import type { ElementEvidence, FixerConfig } from "./types.ts";
export async function captureImage(
  page: Page,
  e: ElementEvidence,
  c: FixerConfig,
): Promise<Buffer> {
  const locator = page.locator(e.selector);
  await locator.scrollIntoViewIfNeeded({ timeout: 3000 });
  await page.waitForTimeout(250);
  const ready = await locator.evaluate(async (el) => {
    const img = el as HTMLImageElement;
    const end = Date.now() + 3000;
    while (Date.now() < end) {
      if (
        img.complete &&
        img.naturalWidth > 0 &&
        (img.naturalWidth <= 2 || img.naturalHeight <= 2)
      )
        return false;
      if (img.complete && img.naturalWidth > 2 && img.naturalHeight > 2) {
        try {
          await img.decode();
        } catch {}
        return true;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  });
  if (!ready)
    throw new Error(
      "Image is unloaded, a placeholder, or too small for a reliable visual description",
    );
  const bytes = await locator.screenshot({
    type: "png",
    animations: "disabled",
    timeout: 3000,
  });
  const png = PNG.sync.read(bytes);
  let min = [255, 255, 255],
    max = [0, 0, 0];
  const step = Math.max(1, Math.floor((png.width * png.height) / 2048));
  for (let pixel = 0; pixel < png.width * png.height; pixel += step)
    for (let ch = 0; ch < 3; ch++) {
      const value = png.data[pixel * 4 + ch];
      min[ch] = Math.min(min[ch], value);
      max[ch] = Math.max(max[ch], value);
    }
  if (Math.max(...max.map((v, i) => v - min[i])) < c.vision.minPixelRange)
    throw new Error(
      "Uniform or placeholder raster: no trustworthy informative caption; remains unfixed",
    );
  return bytes;
}
