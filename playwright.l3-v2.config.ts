import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "l3-v2.spec.ts",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4180" },
  webServer: [
    {
      command: "npx tsx scripts/serve-l3.ts --port 4180",
      url: "http://127.0.0.1:4180/v2.html",
      reuseExistingServer: true,
    },
    {
      command: "node tests/e2e/l3-v2-mock.mjs",
      url: "http://127.0.0.1:4181",
      reuseExistingServer: false,
    },
    {
      command:
        "npx wrangler dev --config tests/e2e/l3-v2/wrangler.toml --persist-to node_modules/.cache/lift-s4-worker-test",
      url: "http://127.0.0.1:4182/v2.html",
      reuseExistingServer: false,
      timeout: 45000,
      stdout: "pipe",
    },
  ],
});
