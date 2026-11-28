import { expect, test } from "@playwright/test";
import { createLiftSelfhost } from "../../selfhost/src/client.ts";
import { loadSelfhostEnv } from "../../selfhost/src/env.ts";
import { startSelfhostEdge, type EdgeStarterConfig } from "../../scripts/selfhost-edge.ts";
import { readFileSync } from "node:fs";

test("real self-hosted flag controls the Worker and served repair", async ({page}) => {
  test.skip(Boolean(process.env.CI) && process.env.LIFT_SELFHOST_LIVE !== "1", "needs a running self-hosted Flagsmith (npm run selfhost:up); set LIFT_SELFHOST_LIVE=1");
  test.setTimeout(120_000);
  const config=JSON.parse(readFileSync("selfhost/edge.example.json","utf8")) as EdgeStarterConfig;
  config.flagName=`lift_edge_e2e_${Date.now()}`;config.workerPort=4125;config.originPort=4126;config.origin="http://127.0.0.1:4126";
  config.lifecycle="test";
  const lift=createLiftSelfhost(loadSelfhostEnv());
  const stack=await startSelfhostEdge(config,true);
  try {
    await lift.setTreatmentWeight(config.flagName,0);
    await page.goto(`${stack.origin}/checkout/`);
    await expect(page.locator("html")).toHaveAttribute("data-lift-edge","injected");
    await expect(page.locator("#shop-trigger")).toHaveJSProperty("tagName","SPAN");
    await lift.setTreatmentWeight(config.flagName,100);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-lift-applied","1");
    await page.getByRole("button",{name:"Shop",exact:true}).press("Enter");
    await expect(page.locator("#checkout-link")).toBeVisible();
    await page.locator("#checkout-link").click();
    await expect(page.getByLabel("Email",{exact:true})).toBeVisible();
    await expect(page.locator("#cart-icon")).toHaveAttribute("aria-label",/cart/i);
  } finally {
    await stack.close();
    const feature=await lift.findFeature(config.flagName);
    if (feature) await lift.deleteFeatureById(feature.id);
  }
});
