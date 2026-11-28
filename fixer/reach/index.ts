import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadavg } from "node:os";
import { chromium } from "@playwright/test";
import { loadConfig } from "../config.ts";
import { evaluateUrl } from "../evaluate.ts";
import { renderReport, escapeHtml as h } from "../report.ts";
import { digest } from "../writer.ts";
import { stripSecretsFromText } from "../../orchestrator/src/secrets.ts";
export function targetUrls(file: string) {
  return [
    ...new Set(
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("#")),
    ),
  ];
}
export async function runIndex(file: string, out: string, configFile?: string) {
  const urls = targetUrls(file);
  if (!urls.length || urls.length > 50) throw Error("Index requires 1–50 URLs");
  const c = loadConfig(configFile);
  c.gemini.enabled = false;
  c.vision.local.enabled = false;
  c.ocr.enabled = false;
  const dir = resolve(out);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  const rows: any[] = [];
  try {
    for (const url of urls) {
      if (loadavg()[0] > 8)
        throw Error(
          "Machine load above 8; index checkpoint saved, retry later",
        );
      const key = digest(url).slice(0, 12);
      const dest = join(dir, key);
      try {
        const r = await evaluateUrl(url, c, dest, browser);
        writeFileSync(join(dest, "report.html"), renderReport(r));
        writeFileSync(join(dest, "config.json"), JSON.stringify(c, null, 2));
        rows.push({
          url,
          status: "scanned",
          before: r.before.findings.length,
          after: r.after.findings.length,
          barriers: r.metrics.barriers_before,
          gate: r.gate,
          report: key + "/report.html",
          at: r.scannedAt,
        });
      } catch (e) {
        rows.push({
          url,
          status: "not_scanned",
          reason: stripSecretsFromText(
            e instanceof Error ? e.message : "Scan failed",
          ),
          at: new Date().toISOString(),
        });
      }
      writeFileSync(join(dir, "index.json"), JSON.stringify(rows, null, 2));
      writeFileSync(join(dir, "index.html"), renderIndex(rows));
      await new Promise((r) => setTimeout(r, 1500));
    }
  } finally {
    await browser.close();
  }
  return {
    scanned: rows.filter((x) => x.status === "scanned").length,
    notScanned: rows.filter((x) => x.status !== "scanned").length,
    report: join(dir, "index.html"),
  };
}
export function renderIndex(rows: any[]) {
  const scanned = rows
    .filter((r) => r.status === "scanned")
    .sort((a, b) => a.before - b.before);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lift · Indian accessibility index · LOCAL ONLY</title><style>body{font:17px/1.6 system-ui;margin:40px;color:#172638;background:#f4f8f6}table{width:100%;border-collapse:collapse;background:white}td,th{padding:14px;text-align:left;border-bottom:1px solid #ccd8d3}a{color:#124d81}details{margin:24px 0}img{width:45%;vertical-align:top}code{overflow-wrap:anywhere}</style><h1>Indian accessibility index</h1><p><strong>LOCAL ONLY · Unpublished research preview.</strong> ${rows.length} URLs attempted. Ranked by ascending detected rule/node + heuristic findings on one page at one time; ties share a rank. Lower is fewer detected barriers, never a compliance score or a judgement of an entire organisation. Groups overlap. Pages that could not be scanned are unranked. “After” is a local simulation; source sites are unchanged. No live fixes deployed.</p><table><tr><th>Rank</th><th>Site</th><th>Before → after</th><th>Barrier groups</th><th>See it fixed</th></tr>${scanned
    .map(
      (r, i) =>
        `<tr><td>${scanned.findIndex((s) => s.before === r.before) + 1}</td><td>${h(r.url)}</td><td>${r.before} → ${r.gate.passed ? r.after : "blocked — not served"}</td><td>${Object.entries(
          r.barriers,
        )
          .map(([k, v]) => h(k) + ": " + h(v))
          .join(
            "<br>",
          )}</td><td><a href="${h(r.report)}">Before / after · ${r.gate.passed ? "gate passed" : "gate blocked"}</a></td></tr>`,
    )
    .join(
      "",
    )}</table>${scanned.map((r) => `<details><summary>${h(r.url)} · inspect local candidate</summary><p>${h(r.at)} · ${r.gate.passed ? "Prepared; owner approval required" : "blocked — not served · original retained"}. Candidate findings: ${r.before} → ${r.after}. ${h(r.gate.reasons?.join("; ") || "")}</p><img src="${h(r.report.replace("report.html", "before.png"))}" alt="Before local repairs"><img src="${h(r.report.replace("report.html", "after.png"))}" alt="Local candidate only; not served when blocked"></details>`).join("")}<h2>Not scanned · unranked</h2><ul>${rows
    .filter((r) => r.status !== "scanned")
    .map((r) => `<li><code>${h(r.url)}</code> — ${h(r.reason)}</li>`)
    .join("")}</ul></html>`;
}
