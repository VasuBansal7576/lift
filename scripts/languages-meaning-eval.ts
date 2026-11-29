import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { LanguageGenerator } from "../fixer/languages/generate.ts";
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
if (!arg("--targets"))
  throw Error("--targets passages JSON required: [{url,language,text}]");
const all: { url: string; language: string; text: string }[] = JSON.parse(
  readFileSync(arg("--targets")!, "utf8"),
);
const batchLimit = process.argv.includes("--defer-embeddings")
  ? 6
  : arg("--provider") === "ollama"
    ? 2
    : 3;
const offset = Number(arg("--offset") || 0),
  limit = Math.min(batchLimit, Number(arg("--limit") || batchLimit));
const targets = all.slice(offset, offset + limit);
const out = resolve(arg("--out") || "artifacts/languages-meaning");
mkdirSync(out, { recursive: true });
const generator = new LanguageGenerator(
  arg("--model"),
  arg("--cache") || join(out, "cache"),
  18,
  {
    deferEmbeddings: process.argv.includes("--defer-embeddings"),
    provider: arg("--provider") === "ollama" ? "ollama" : "gemini",
  },
);
const rows = [];
for (const t of targets) {
  const started = Date.now(),
    previousCalls = generator.calls;
  const result = await generator.rewrite(t.text, t.language, t.language);
  rows.push({
    ...t,
    at: new Date().toISOString(),
    protocol:
      "native-language names + strict JSON + complete-content instruction",
    elapsedMs: Date.now() - started,
    generationCalls: generator.calls - previousCalls,
    ...result,
  });
  writeFileSync(
    join(out, `results-${offset}.json`),
    JSON.stringify(rows, null, 2),
  );
  process.stderr.write(
    `${t.language}: ${result.text ? "passed" : result.unevaluated || result.gate?.hardFails.join(", ")}\n`,
  );
}
console.log(
  JSON.stringify({
    score: rows.filter((r) => r.text).length / Math.max(1, rows.length),
    metrics: {
      attempted: rows.length,
      passed: rows.filter((r) => r.text).length,
      modelCalls: generator.calls,
      failures: rows
        .filter((r) => !r.text)
        .map((r) => ({
          language: r.language,
          url: r.url,
          unevaluated: r.unevaluated,
          hardFails: r.gate?.hardFails,
        })),
    },
    scope:
      "Automatic native-language easy-read + blind back-translation + LaBSE + judge, not bilingual human verification",
  }),
);
