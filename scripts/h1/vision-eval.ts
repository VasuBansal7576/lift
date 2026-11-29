/**
 * H1 vision eval: runs the extension's own prompts, options and sanitiser through a local Ollama
 * vision model for a window of images, and records the raw output, the cleaned answer, any rejection
 * and latency for every request. Nothing is filtered out, so failures stay in the record.
 *
 *   npx tsx scripts/h1/vision-eval.ts --model moondream --mode honest \
 *     --images <dir> --meta <meta.json> --from 0 --count 6 --out <file.json>
 *
 * Only http://127.0.0.1:4148 is contacted. One request at a time. Windows of ≤18 requests (6 images × 3 questions).
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { LOOPBACK_ENDPOINT, ANSWER_OPTIONS, buildPrompt, sanitiseAnswer, type PromptMode } from "../../passport/ask-core.ts";

function arg(name: string, fallback?: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  if (fallback !== undefined) return fallback;
  throw new Error(`missing --${name}`);
}

const model = arg("model");
const mode = arg("mode", "honest") as PromptMode;
const imagesDir = resolve(arg("images"));
const out = resolve(arg("out"));
const from = Number(arg("from", "0"));
const count = Number(arg("count", "6"));
const questions = ["Describe it", "What text is in it?", "What colour is it?"];
const meta = JSON.parse(await readFile(resolve(arg("meta")), "utf8")) as Record<string, { source?: string; label?: string }>;

const files = (await readdir(imagesDir)).filter((f) => /\.jpe?g$/i.test(f)).sort().slice(from, from + count);
if (files.length * questions.length > 18) throw new Error("window exceeds 18 requests");

const rows: unknown[] = [];
for (const file of files) {
  const images = [(await readFile(join(imagesDir, file))).toString("base64")];
  for (const question of questions) {
    const started = Date.now();
    let raw = "";
    let error: string | null = null;
    try {
      const response = await fetch(LOOPBACK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt: buildPrompt(question, mode), images, stream: false, keep_alive: "5m", options: ANSWER_OPTIONS }),
        signal: AbortSignal.timeout(120_000),
      });
      const data = (await response.json()) as { response?: string };
      raw = data.response ?? "";
      if (!response.ok) error = `http ${response.status}`;
    } catch (e) {
      error = (e as Error).message;
    }
    const ms = Date.now() - started;
    const clean = sanitiseAnswer(raw);
    rows.push({
      model,
      mode,
      image: file,
      source: meta[file]?.source ?? null,
      label: meta[file]?.label ?? null,
      question,
      prompt: buildPrompt(question, mode),
      raw,
      answer: clean.ok ? clean.text : "",
      rejected: clean.ok ? null : clean.reason,
      error,
      ms,
      at: new Date().toISOString(),
    });
    console.error(`${model}/${mode} ${file} | ${question} | ${clean.ok ? clean.text.slice(0, 80) : "(" + (clean.ok ? "" : clean.reason) + ")"} | ${ms}ms`);
  }
}
await writeFile(out, JSON.stringify({ model, mode, endpoint: LOOPBACK_ENDPOINT, options: ANSWER_OPTIONS, rows }, null, 2) + "\n");
console.log(out);
