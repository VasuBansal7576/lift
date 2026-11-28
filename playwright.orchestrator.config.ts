import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: ["**/orch-gate.spec.ts", "**/evolution.spec.ts"],
  workers: 1,
  timeout: 180000,
  use: { headless: true },
  reporter: "list",
  webServer: {
    command: "npx tsx scripts/serve-site.ts --port 4163 --allow-mock",
    url: "http://127.0.0.1:4163",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
