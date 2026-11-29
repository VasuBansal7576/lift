import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { languageResults } from "../fixer/languages/results.ts";
const file = process.argv[2];
if (!file) throw Error("Usage: tsx scripts/languages-report.ts <results.json>");
const data = JSON.parse(readFileSync(file, "utf8"));
const results = languageResults(data.rows);
const escape = (v: unknown) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const names = new Intl.DisplayNames(["en"], { type: "language" });
const rows = Object.entries(results.metrics.byLanguage)
  .map(
    ([lang, r]) =>
      `<tr><th scope="row">${escape(names.of(lang))}<small>${lang}</small></th><td>${r.measured}/${r.attempted}</td><td>${r.correctDecisions}/${r.decided}<small>${r.abstained} abstained</small></td><td>${r.candidateCorrect}/${r.idMeasured}</td><td>${r.langFixMeasured ? `${r.correctLangFixes}/${r.langFixMeasured}` : "Not measured"}</td><td>${r.outputIDVerified}/${r.spokenRepairs}<small>${r.outputIDUncertain} uncertain copies</small></td><td>${r.gatePassed}/${r.gateMeasured}</td></tr>`,
  )
  .join("");
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Lift · language evaluation</title><style>body{font:17px/1.45 system-ui;margin:36px;background:#f3f6f4;color:#142c2c}h1{font-size:34px;margin:6px 0}.eyebrow{color:#416660;font-weight:650}p{max-width:115ch}table{border-collapse:collapse;width:100%;background:white;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:10px 14px;border-bottom:1px solid #d4dfdb}thead{background:#143f38;color:white}small{display:block;font-size:12px;font-weight:400;color:#526a64}thead small{color:white}.stats{display:flex;gap:20px;margin:20px 0}.stats div{background:white;padding:12px 20px;border:1px solid #cfdbd4;border-radius:10px}strong{font-size:24px}.note{font-size:14px;color:#405952}details{margin-top:22px}</style><p class="eyebrow">LIFT · S15 · LIVE PUBLIC PAGE AUDIT</p><h1>Language coverage, with abstentions visible</h1><p>Real page text; publisher editions and native headings provide human-checkable language signals. Repairs were applied only in isolated local browser contexts. Source sites were unchanged.</p><div class="stats"><div><strong>${results.metrics.measured}/${results.metrics.attempted}</strong><br>pages measured</div><div><strong>${results.metrics.languages}</strong><br>languages attempted</div><div><strong>${results.metrics.correctDecisions}/${results.metrics.decided}</strong><br>confident ID decisions correct</div><div><strong>${results.metrics.abstained}</strong><br>ID abstentions</div></div><table><thead><tr><th>Language</th><th>Pages<small>measured / tried</small></th><th>Confident ID<small>correct / decided</small></th><th>Top guess<small>correct / measured</small></th><th>Real lang fixes<small>correct / proposed</small></th><th>Repair language<small>ID verified / spoken repairs</small></th><th>No-new-axe<small>passed / measured</small></th></tr></thead><tbody>${rows}</tbody></table><p class="note">No original lang defect means lang-fix correctness was not measured. Missing/wrong declarations are tested separately in labelled synthetic Chromium fixtures. An uncertain short literal author copy is not a verified generated translation. Dynamic pages can introduce findings between captures; those candidates remain blocked. The gate is not a compliance guarantee.</p><details><summary>Failures retained by language</summary><pre>${escape(JSON.stringify(results.metrics.byLanguage, null, 2))}</pre></details><p class="note">Captured ${escape(data.at)} · Combined ID + axe coverage score ${results.score.toFixed(3)} · No bilingual review or conversion winners claimed.</p></html>`;
const out = resolve(dirname(file));
writeFileSync(join(out, "summary.json"), JSON.stringify(results, null, 2));
writeFileSync(join(out, "language-results.html"), html);
console.log(
  JSON.stringify({
    html: join(out, "language-results.html"),
    summary: join(out, "summary.json"),
    ...results,
  }),
);
