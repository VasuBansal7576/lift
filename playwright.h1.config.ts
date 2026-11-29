import { defineConfig } from "@playwright/test";

// H1 (ask-this-image + Alt+L panel): one spec, one worker, no shared web servers.
// It needs the local qwen2.5vl:3b model on 127.0.0.1:4148 (see docs/how-it-works.md#ask-image-and-quick-support).
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: /h1-ask-image\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  reporter: [["list"]],
  use: { headless: true },
  projects: [{ name: "h1-extension", use: { headless: true } }],
});
