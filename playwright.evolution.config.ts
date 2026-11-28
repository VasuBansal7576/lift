import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "evolution.spec.ts",
  workers: 1,
  timeout: 120000,
  use: { headless: true },
  reporter: "list",
});
