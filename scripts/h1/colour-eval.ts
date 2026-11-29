/**
 * Offline eval of the deterministic colour measurement (no model, no network).
 * Decodes PNG files, downscales to 96 px (as the extension does), measures, and writes every result.
 *   npx tsx scripts/h1/colour-eval.ts --images <dir-of-png> --meta <meta.json> --out <file.json>
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import { colourSentence, downscaleRGBA, measureColours } from "../../passport/colour-measure.ts";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
  return process.argv[i + 1];
}

const dir = resolve(arg("images"));
const meta = JSON.parse(await readFile(resolve(arg("meta")), "utf8")) as Record<string, { label?: string }>;
const out = resolve(arg("out"));
const rows = [];
for (const file of (await readdir(dir)).filter((f) => f.endsWith(".png")).sort()) {
  const png = PNG.sync.read(await readFile(join(dir, file)));
  const pixels = downscaleRGBA({ data: png.data, width: png.width, height: png.height }, 96);
  const report = measureColours(pixels);
  const sentence = colourSentence(report);
  rows.push({
    image: file.replace(/\.png$/, ".jpg"),
    label: meta[file.replace(/\.png$/, ".jpg")]?.label ?? null,
    sentence,
    greyscale: report.greyscale,
    groups: report.groups.map((g) => ({ name: g.name, share: Math.round(g.share * 1000) / 1000 })),
  });
  console.error(file, "|", sentence);
}
await writeFile(out, JSON.stringify({ method: "deterministic-lab-kmeans-k5", rows }, null, 2) + "\n");
console.log(out);
