import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
// S7 owns this port and starts no other stream's local servers.
export default defineConfig({
  testDir: "../tests/e2e",
  testMatch: ["checkout-runtime.spec.ts", "runtime-security.spec.ts", "evolution.spec.ts"],
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4240", headless: true },
  webServer: {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    command: "npx tsx scripts/serve-site.ts --port 4240 --allow-mock",
    url: "http://127.0.0.1:4240",
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
