import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"tests/e2e",testMatch:"selfhost-live.spec.ts",workers:1,use:{headless:true},timeout:60_000});
