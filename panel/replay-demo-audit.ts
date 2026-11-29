import { chromium } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const dir = "/Users/vasu/Desktop/lift-ops/proofs/s12/replay-audit";
await mkdir(dir, { recursive: true });
const source =
  "/Users/vasu/Desktop/lift-ops/proofs/s12/demo/before/keyboard/trace.json";
const saved = JSON.parse(await readFile(source, "utf8"));
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    recordVideo: { dir, size: { width: 1024, height: 768 } },
    viewport: { width: 1024, height: 768 },
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4340/checkout/");
  await page.waitForTimeout(600);
  const semantics = await page.evaluate(() => ({
    shop: {
      tag: document.getElementById("shop-trigger")?.tagName,
      tabIndex: (document.getElementById("shop-trigger") as HTMLElement)
        ?.tabIndex,
    },
    cart: {
      tag: document.getElementById("cart-icon")?.tagName,
      tabIndex: (document.getElementById("cart-icon") as HTMLElement)?.tabIndex,
      pseudo: getComputedStyle(
        document.getElementById("cart-icon")!,
        "::before",
      ).content,
    },
  }));
  const actions = [];
  for (const row of saved.trace) {
    if (row.action.type !== "key")
      throw new Error("Saved keyboard trace contains non-key action");
    await page.keyboard.press(row.action.key);
    await page.waitForTimeout(250);
    actions.push({
      key: row.action.key,
      after: await page.evaluate(() => ({
        url: location.href,
        activeElement: {
          tag: document.activeElement?.tagName,
          id: document.activeElement?.id,
          text: document.activeElement?.textContent?.trim().slice(0, 80),
          tabIndex: (document.activeElement as HTMLElement)?.tabIndex,
        },
        checkoutVisible: !document.getElementById("checkout")?.hidden,
      })),
    });
  }
  await page.screenshot({ path: dir + "/final.png" });
  await page.waitForTimeout(800);
  const video = page.video();
  await context.close();
  const report = {
    label: "SIMULATED",
    mode: "REPLAY of saved original successful attempt; assessor focus added during replay",
    source,
    semantics,
    actions,
    videoPath: await video?.path(),
  };
  await writeFile(dir + "/audit.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
}
