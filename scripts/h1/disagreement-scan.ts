/**
 * Offline scan: for each eval image, compares the stored plain-prompt colour answer with the pixel measurement
 * and reports where disagreesWithPixels() fires. No model call.
 *   npx tsx scripts/h1/disagreement-scan.ts --images <png-dir> --runs <runs-dir>
 */
import { readFile, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import { colourSentence, disagreesWithPixels, downscaleRGBA, measureColours } from "../../passport/colour-measure.ts";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
  return process.argv[i + 1];
}
const imagesDir = resolve(arg("images"));
const runsDir = resolve(arg("runs"));
const plain: Record<string, string> = {};
for (const f of (await readdir(runsDir)).filter((f) => f.startsWith("qwen2.5vl-3b-plain"))) {
  for (const r of JSON.parse(readFileSync(join(runsDir, f), "utf8")).rows)
    if (r.question === "What colour is it?" && !plain[r.image]) plain[r.image] = r.answer;
}
for (const f of (await readdir(imagesDir)).filter((f) => f.endsWith(".png")).sort()) {
  const png = PNG.sync.read(await readFile(join(imagesDir, f)));
  const report = measureColours(downscaleRGBA({ data: png.data, width: png.width, height: png.height }, 96));
  const id = f.replace(/\.png$/, ".jpg");
  const answer = plain[id] ?? "";
  console.log(
    `${id}\t${disagreesWithPixels(answer, report) ? "DISAGREE" : "agree"}\t${colourSentence(report)}\t${answer.slice(0, 80)}`,
  );
}
