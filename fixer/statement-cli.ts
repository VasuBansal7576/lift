#!/usr/bin/env -S npx tsx
// npm run statement -- --result <L1 result.json> [--out directory] [--law eaa|ada|rpwd|all]
// Writes accessibility-statement-<law>.md and .html drafts built only from the scan data.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  LAWS,
  buildStatement,
  renderStatementHtml,
  renderStatementMarkdown,
  type Law,
} from "./statement.ts";

const USAGE =
  "Usage: npm run statement -- --result <L1 result.json> [--out directory] [--law eaa|ada|rpwd|all]";

export function main(argv = process.argv.slice(2)): void {
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const file = arg("--result");
  if (!file) throw new Error(USAGE);
  const lawArg = arg("--law") ?? "all";
  if (lawArg !== "all" && !LAWS.includes(lawArg as Law))
    throw new Error(`--law must be one of ${LAWS.join(", ")} or all`);
  const laws: readonly Law[] = lawArg === "all" ? LAWS : [lawArg as Law];

  let result: unknown;
  try {
    result = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(
      `Could not read ${file} as JSON: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  }
  const out = resolve(arg("--out") ?? join(dirname(resolve(file)), "statement"));
  mkdirSync(out, { recursive: true });

  const files: string[] = [];
  let summary: { status: string; knownIssues: number } | undefined;
  for (const law of laws) {
    const model = buildStatement(result, law);
    summary ??= { status: model.status.key, knownIssues: model.knownIssues };
    const md = join(out, `accessibility-statement-${law}.md`);
    const html = join(out, `accessibility-statement-${law}.html`);
    writeFileSync(md, renderStatementMarkdown(model));
    writeFileSync(html, renderStatementHtml(model));
    files.push(md, html);
  }
  console.log(JSON.stringify({ ...summary, files }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Statement generation failed");
    process.exitCode = 1;
  }
}
