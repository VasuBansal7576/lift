import { fileURLToPath } from "node:url";
// Keep the original no-argument npm fixture workflow; a URL selects the new auditor.
if (process.argv.length === 2) {
  process.argv[1] = fileURLToPath(new URL("../agent/src/scan.ts", import.meta.url));
  await import("../agent/src/scan.ts");
} else {
  process.argv.splice(2, 0, "scan");
  await import("./cli.ts");
}
