/**
 * H1 honesty check: runs the same prompts the extension sends (promptFor) through the local
 * moondream model for a folder of real images, and writes every answer, including bad ones.
 *
 *   npx tsx scripts/h1/moondream-eval.ts --images <dir> --out <file.json> [--questions "Describe it,What colour is it?"]
 *
 * Only http://127.0.0.1:4148 is contacted. Requests run one at a time; ≤20 per invocation.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { LOOPBACK_ENDPOINT, VISION_MODEL, promptFor } from "../../passport/ask-core.ts";

function arg(name: string, fallback?: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  if (fallback !== undefined) return fallback;
  throw new Error(`missing --${name}`);
}

const imagesDir = resolve(arg("images"));
const out = resolve(arg("out"));
const questions = arg("questions", "Describe it,What colour is it?").split(",").map((q) => q.trim());
const meta = JSON.parse(arg("meta", "{}")) as Record<string, { source?: string; label?: string }>;

const files = (await readdir(imagesDir)).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
if (files.length * questions.length > 20) throw new Error("batch exceeds 20 requests");

const rows: unknown[] = [];
for (const file of files) {
  const images = [(await readFile(join(imagesDir, file))).toString("base64")];
  for (const question of questions) {
    const started = Date.now();
    let answer = "";
    let error: string | null = null;
    try {
      const response = await fetch(LOOPBACK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: VISION_MODEL, prompt: promptFor(question), images, stream: false, keep_alive: "5m" }),
        signal: AbortSignal.timeout(120_000),
      });
      const data = (await response.json()) as { response?: string };
      answer = (data.response ?? "").replace(/\s+/g, " ").trim();
      if (!response.ok) error = `http ${response.status}`;
    } catch (e) {
      error = (e as Error).message;
    }
    rows.push({
      image: file,
      source: meta[file]?.source ?? null,
      label: meta[file]?.label ?? null,
      question,
      prompt: promptFor(question),
      answer,
      empty: answer === "",
      error,
      ms: Date.now() - started,
      at: new Date().toISOString(),
    });
    console.error(`${file} | ${question} | ${answer.slice(0, 90) || "(empty)"} | ${Date.now() - started}ms`);
  }
}
await writeFile(out, JSON.stringify({ model: VISION_MODEL, endpoint: LOOPBACK_ENDPOINT, rows }, null, 2) + "\n");
console.log(out);
