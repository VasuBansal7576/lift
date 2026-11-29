/** Read-only final capture in a fresh Playwright browser; login is never recorded. */
import { chromium } from "@playwright/test";
import { parseArgs } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { homedir } from "node:os";
import dotenv from "dotenv";
import { Admin, snapshot } from "./admin.ts";
const { values: v } = parseArgs({
  options: {
    out: { type: "string" },
    origin: { type: "string" },
    identity: { type: "string" },
    segment: { type: "string" },
  },
});
if (!v.out || !v.identity || !v.segment)
  throw new Error("--out, --identity and --segment are required");
dotenv.config({ path: resolve(homedir(), ".config/lift/lift.env") });
const prefix = "LIFT_SELFHOST_FLAGSMITH_",
  origin = v.origin ?? "http://127.0.0.1:4360",
  dashboard = process.env[prefix + "DASHBOARD_URL"]!;
if (
  new URL(origin).hostname !== "127.0.0.1" ||
  new URL(dashboard).hostname !== "127.0.0.1"
)
  throw new Error(
    "This authorized proof captures only dedicated loopback demo resources",
  );
const root = resolve(v.out);
await mkdir(root, { recursive: true });
const cfg = (await fetch(origin + "/config.json").then((r) => r.json())) as {
  flag: string;
};
if (cfg.flag !== "checkout_redesign_s13")
  throw new Error(
    "Proof is restricted to the dedicated SIMULATED checkout flag",
  );
const admin = new Admin(
    process.env[prefix + "ADMIN_API_URL"]!,
    process.env[prefix + "ADMIN_API_TOKEN"]!,
  ),
  environmentKey = process.env[prefix + "ENVIRONMENT_KEY"]!,
  project = Number(process.env[prefix + "PROJECT_ID"]);
const s = await snapshot(admin, {
  baseUrl: admin.baseUrl,
  project,
  environmentKey,
  flag: cfg.flag,
});
const segment = await admin.get<{ id: number; name: string }>(
  `projects/${project}/segments/${Number(v.segment)}/`,
);
if (!segment.name.includes("_lift_keyboard_"))
  throw new Error("Expected the recorded keyboard need segment");
const evalUrl = (need: string) =>
  origin + "/evaluate?" + new URLSearchParams({ id: v.identity!, need });
const before = (await fetch(evalUrl("")).then((r) => r.json())) as {
  variant: unknown;
  source: string;
};
const after = (await fetch(evalUrl("keyboard")).then((r) => r.json())) as {
  variant: unknown;
  source: string;
};
if (
  before.variant === after.variant ||
  after.variant !== s.variants.find((v) => v.id === null)?.value
)
  throw new Error(
    "Selected identity does not demonstrate a real contrasting Flagsmith decision; no manufactured contrast",
  );
const browser = await chromium.launch({ headless: true });
process.once("SIGTERM", () => {
  void browser.close().finally(() => process.exit(143));
});
let videoPath: string | null = null;
try {
  const auth = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  await auth.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    const safe =
      ["GET", "HEAD", "OPTIONS"].includes(req.method()) ||
      (url.origin === new URL(dashboard).origin &&
        url.pathname === "/api/v1/auth/login/");
    return safe ? route.continue() : route.abort("blockedbyclient");
  });
  let storage: Awaited<ReturnType<typeof auth.storageState>>;
  try {
    const page = await auth.newPage();
    await page.goto(dashboard.replace(/\/$/, "") + "/login");
    const password = page.locator('[data-test="password"]');
    await password.waitFor();
    if ((await password.getAttribute("type")) !== "password")
      throw new Error("Unsafe password field");
    await page
      .locator('[data-test="email"]')
      .fill(process.env[prefix + "BOOTSTRAP_EMAIL"]!);
    await password.fill(process.env[prefix + "BOOTSTRAP_PASSWORD"]!);
    await password.press("Enter");
    await page.waitForURL(/\/(organisation|project)/, { timeout: 20000 });
    storage = await auth.storageState();
  } catch {
    throw new Error(
      "Off-camera Flagsmith sign-in failed; no credentials or login footage recorded",
    );
  } finally {
    await auth.close();
  }
  const context = await browser.newContext({
    storageState: storage,
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
    recordVideo: { dir: root, size: { width: 1280, height: 800 } },
  });
  await context.route("**/*", (route) =>
    ["GET", "HEAD", "OPTIONS"].includes(route.request().method())
      ? route.continue()
      : route.abort("blockedbyclient"),
  );
  const page = await context.newPage(),
    video = page.video();
  try {
    await page.goto(origin + "/scorecard");
    await page
      .getByRole("heading", { name: "GUARDRAIL BREACH", exact: true })
      .waitFor();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: resolve(root, "final-scorecard.png") });
    await page
      .getByRole("heading", {
        name: "Safety proposals · awaiting typed approval",
      })
      .scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: resolve(root, "final-proposals.png") });
    await page.goto(
      `${dashboard.replace(/\/$/, "")}/project/${project}/environment/${environmentKey}/features?feature=${s.feature.id}&tab=segment-overrides`,
    );
    await page.locator('[data-test="segment_overrides"]').waitFor();
    await page.locator('[data-test="segment_overrides"]').click();
    await page.getByText(segment.name, { exact: true }).first().waitFor();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: resolve(root, "final-native-override.png") });
    await page.goto(
      origin + "/?" + new URLSearchParams({ need: "", id: v.identity! }),
    );
    await page
      .getByText("variant " + String(before.variant), { exact: false })
      .waitFor();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1000);
    if (await page.getByText("Order confirmed", { exact: true }).isVisible())
      throw new Error(
        "Unexpected success in the unadapted keyboard check; keep actual evidence",
      );
    await page.screenshot({
      path: resolve(root, "native-B-keyboard-blocked.png"),
    });
    await page.goto(
      origin +
        "/?" +
        new URLSearchParams({ need: "keyboard", id: v.identity! }),
    );
    await page
      .getByText("variant " + String(after.variant), { exact: false })
      .waitFor();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.getByText("Order confirmed", { exact: true }).waitFor();
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: resolve(root, "native-keyboard-A-confirmed.png"),
    });
  } finally {
    await context.close();
    videoPath = await video!.path();
  }
  await writeFile(
    resolve(root, "capture.json"),
    JSON.stringify(
      {
        label: "SIMULATED",
        capturedAt: new Date().toISOString(),
        browser:
          "Fresh Playwright Chromium with separate off-camera login context; storage stays in memory",
        flag: cfg.flag,
        featureId: s.feature.id,
        segment: segment.id,
        identity: v.identity,
        before,
        after,
        videoPath,
        readonly: true,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      label: "SIMULATED",
      videoPath,
      scope:
        "Fresh Playwright native UI and actual trait evaluation; no Flagsmith mutations or experiment events",
    }),
  );
} finally {
  await browser.close();
}
