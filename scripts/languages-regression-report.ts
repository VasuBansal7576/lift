import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const file = process.argv[2];
if (!file) throw Error("Pass regression results.json");
const data = JSON.parse(readFileSync(file, "utf8"));
const escape = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const compared = data.rows.filter((r: any) => r.status === "compared");
const pair = (r: any, k: string) => `${r.main[k]} → ${r.branch[k]}`;
const rows = data.rows
  .map((r: any) =>
    r.status !== "compared"
      ? `<tr><th scope="row">${escape(r.url)}</th><td colspan="6">Source unavailable: ${escape(r.error)}</td></tr>`
      : `<tr><th scope="row">${escape(r.url)}<small>${escape(r.expected)}</small></th><td>${pair(r, "labels")}</td><td>${pair(r, "alts")}</td><td><span class="meter"><i style="width:${Math.min(100, r.branch.patches * 2)}%"></i></span>${pair(r, "patches")}</td><td>${r.branch.newViolations}</td><td>${escape(r.capture.lang || "missing")} → ${escape(r.branch.lang || "missing")}</td><td>${escape(r.main.gate.status)} → ${escape(r.branch.gate.status)}<small>${escape(r.failures.join("; "))}</small></td></tr>`,
  )
  .join("");
const missingFixed = compared.filter(
  (r: any) =>
    !r.capture.lang &&
    r.branch.language?.reliable &&
    r.branch.gate.passed &&
    r.branch.lang &&
    !r.branch.afterHtmlHasLang,
).length;
const failures = compared.flatMap((r: any) => r.failures);
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><style>body{margin:0;color:var(--foreground);font:13px/1.45 var(--font-sans)}p{margin:0 0 14px}table{border-collapse:collapse;width:100%;table-layout:fixed;font-variant-numeric:tabular-nums}th,td{padding:8px 5px;text-align:left;border-bottom:1px solid var(--border);overflow-wrap:anywhere}th:first-child{width:25%}thead{color:var(--muted-foreground)}small{display:block;color:var(--muted-foreground);font-size:11px}.meter{display:block;background:var(--secondary);width:60px;height:5px;border-radius:3px}.meter i{display:block;background:var(--success);height:5px;border-radius:3px}details{margin-top:14px}summary{cursor:pointer}.note{margin-top:14px;color:var(--muted-foreground);font-size:12px}</style><body><p><strong>Current main → S15 · same captured public HTTP responses</strong><br>${data.rows.length} attempts · ${compared.length} paired production audits · ${failures.length} regression assertions failed · ${missingFixed} confident missing document languages fixed.</p><table><thead><tr><th>Public source</th><th>Labels</th><th>Nonempty alt</th><th>All gated ops</th><th>New axe</th><th>Document lang</th><th>Gate</th></tr></thead><tbody>${rows}</tbody></table><p class="note">Every arrow is main → branch except document language, which is original → branch. Bars show branch operations out of the common 50-operation budget. Models/OCR off; literal/derived names retain their existing owner-review provenance. The WAI sources are public intentionally inaccessible demonstrations. Source scripts remain active; capture only pauses supported public autoplay APIs. No user traffic or source website changed. An unstable gate is not a successful repair.</p><details><summary>Method and retained failures</summary><p>Baseline ${escape(data.baselineRef)} was archived unmodified. HAR replay aborts absent resources; successful document-response digests must match the original capture for both engines. All models and OCR are disabled equally. The harness asserts no gated label, alt or operation count drop when main passes; zero new violations; confident missing language corrected; and at least ten completed paired pages. An earlier failing run remains in the ops ledger. Example.com's current retained source is multilingual, so its document ID abstention is reported rather than calling it an English detection failure. Source failures are retained without another request.</p></details></body></html>`;
writeFileSync(join(dirname(file), "comparison.html"), html);
console.log(
  JSON.stringify({
    pages: compared.length,
    failures: failures.length,
    missingFixed,
    html: join(dirname(file), "comparison.html"),
  }),
);
