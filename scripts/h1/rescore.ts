/**
 * Re-applies the current sanitiser to recorded raw model outputs (no model calls).
 *   npx tsx scripts/h1/rescore.ts <runs-dir>
 * Keeps raw text and updates answer/rejected, so a sanitiser change can be audited offline.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { sanitiseAnswer } from "../../passport/ask-core.ts";

const dir = resolve(process.argv[2]);
for (const file of (await readdir(dir)).filter((f) => f.endsWith(".json")).sort()) {
  const data = JSON.parse(await readFile(join(dir, file), "utf8"));
  for (const row of data.rows) {
    const clean = sanitiseAnswer(row.raw);
    row.answer = clean.ok ? clean.text : "";
    row.rejected = clean.ok ? null : clean.reason;
  }
  await writeFile(join(dir, file), JSON.stringify(data, null, 2) + "\n");
}
console.log("rescored", dir);
