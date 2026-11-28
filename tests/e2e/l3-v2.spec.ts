import { test, expect } from "@playwright/test";
declare global {
  interface Window {
    LiftL3V2: any;
    __LIFT_L3_V2_NO_AUTO__: boolean;
  }
}
const needs = [
  "overload",
  "reading_difficulty",
  "motor_difficulty",
  "time_pressure",
  "lost_memory",
  "form_struggle",
];
test("edge pre-applies evaluated identity flags before JavaScript and keeps cache private", async ({
  request,
}) => {
  const identity = "lift-l3-01234567-1234-1234-1234-012345678901";
  const cookie = encodeURIComponent(
    JSON.stringify({ id: identity, at: Date.now(), bits: "111111" }),
  );
  const response = await request.get("http://127.0.0.1:4182/v2.html", {
    headers: { Accept: "text/html", Cookie: `lift_l3_session=${cookie}` },
  });
  const html = await response.text();
  for (const need of needs) expect(html).toContain(`data-lift-l3-${need}`);
  expect(html).toContain('id="lift-l3-config"');
  expect(html).toContain("/__lift/runtime/l3-v2.js");
  expect(response.headers()["cache-control"]).toContain("no-store");
  const stale = encodeURIComponent(
    JSON.stringify({ id: identity, at: 1, bits: "111111" }),
  );
  const old = await request.get("http://127.0.0.1:4182/v2.html", {
    headers: { Accept: "text/html", Cookie: `lift_l3_session=${stale}` },
  });
  expect(await old.text()).not.toMatch(/<html[^>]*data-lift-l3-overload/);
});
test("client enter, no-flap hold, Undo, persistent page preference, restart and fail-open", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__LIFT_L3_V2_NO_AUTO__ = true;
  });
  await page.goto("/v2.html");
  await page.evaluate(async () => {
    const { createBalancer } = await import(String("/runtime/l3-v2.js"));
    const config = await (await fetch("/runtime/l3-config.json")).json();
    window.LiftL3V2 = createBalancer({
      config,
      connection: {
        flagsmithApiUrl: "http://127.0.0.1:4181/api/v1/",
        flagsmithEnvironmentKey: "public",
      },
    });
    window.LiftL3V2.start();
  });
  await page.locator("[data-lift-demo-biometric]").fill("100");
  await expect(page.locator("html")).toHaveAttribute(
    "data-lift-l3-overload",
    "",
  );
  await expect(
    page.getByRole("status").filter({ hasText: "We simplified this page" }),
  ).toBeVisible();
  await page.locator("[data-lift-demo-biometric]").fill("0");
  await page.waitForTimeout(1800);
  await expect(page.locator("html")).toHaveAttribute(
    "data-lift-l3-overload",
    "",
  );
  await page.getByRole("button", { name: "Keep always", exact: true }).click();
  const preference = await page.evaluate(() =>
    localStorage.getItem("lift-page-preferences-v2"),
  );
  expect(preference).toBe('["quietMedia"]');
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-lift-l3-overload",
  );
  await expect(page.locator("aside")).toBeVisible();
  await page.evaluate(() => {
    window.LiftL3V2.stop();
    window.LiftL3V2.start();
  });
  expect(await page.locator("#lift-l3-banner").count()).toBe(1);
  await page.evaluate(async () => {
    window.LiftL3V2.stop();
    sessionStorage.removeItem("lift-l3-undo-v2");
    const { createBalancer } = await import(String("/runtime/l3-v2.js"));
    const config = await (await fetch("/runtime/l3-config.json")).json();
    window.LiftL3V2 = createBalancer({
      config,
      connection: {
        flagsmithApiUrl: "http://127.0.0.1:4189/api/v1/",
        flagsmithEnvironmentKey: "public",
      },
    });
    window.LiftL3V2.start();
  });
  await page.locator("[data-lift-demo-biometric]").fill("100");
  await page.waitForFunction(() => window.LiftL3V2.snapshot().states.overload);
  expect(await page.evaluate(() => window.LiftL3V2.snapshot().offline)).toBe(
    true,
  );
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-lift-l3-overload",
  );
});

for (const scenario of [
  { width: 1280, fontPx: 16 },
  { width: 320, fontPx: 16 },
  { width: 320, fontPx: 32 },
]) {
  test(`consent never covers keyboard focus at ${scenario.width}px / ${scenario.fontPx}px text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: scenario.width, height: 640 });
    await page.addInitScript(() => {
      window.__LIFT_L3_V2_NO_AUTO__ = true;
    });
    await page.goto("/v2.html");
    await page.evaluate(async ({ fontPx }) => {
      document.documentElement.style.fontSize = `${fontPx}px`;
      document.head.querySelectorAll("style").forEach((n) => n.remove());
      document.body.style.cssText = "margin:0;max-width:100%;font:inherit";
      document.body.innerHTML =
        '<main style="padding:12px;max-width:100%;box-sizing:border-box"><h1>Complete your task</h1>' +
        Array.from(
          { length: 8 },
          (_, i) =>
            `<div style="padding:44px 0"><label style="display:block">Field ${i + 1}<input style="display:block;max-width:100%;box-sizing:border-box;font:inherit;height:44px" aria-label="Field ${i + 1}"></label></div>`,
        ).join("") +
        "<button>Finish</button></main>";
      const { createResponses } = await import(
        String("/runtime/l3-responses.js")
      );
      const responses = createResponses(document);
      responses.apply({ motor_difficulty: true });
      window.focus();
    }, scenario);
    const banner = page.getByRole("region", { name: "Page adaptations" });
    await expect(banner).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    let fieldsSeen = 0;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        if (!el || el === document.body) return null;
        const r = el.getBoundingClientRect(),
          b = document
            .querySelector("#lift-l3-banner")!
            .getBoundingClientRect();
        const owned = !!el.closest("#lift-l3-banner");
        const intersection =
          !owned &&
          r.left < b.right &&
          r.right > b.left &&
          r.top < b.bottom &&
          r.bottom > b.top;
        const hit = document.elementFromPoint(
          (r.left + r.right) / 2,
          (r.top + r.bottom) / 2,
        );
        return {
          label: el.getAttribute("aria-label") || el.textContent,
          intersection,
          hit: hit === el || el.contains(hit),
          owned,
        };
      });
      if (focus && !focus.owned) {
        expect(focus.intersection, `banner intersects ${focus.label}`).toBe(
          false,
        );
        expect(focus.hit, `focus on ${focus.label} must be visible`).toBe(true);
        fieldsSeen++;
      }
    }
    expect(fieldsSeen).toBeGreaterThanOrEqual(8);
  });
}
