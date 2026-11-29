import { panelSection } from "../panel/report.ts";
import type { SiteResult } from "./types.ts";
import { digest } from "./writer.ts";
import { LAWS, LAW_LABELS, statementBundle } from "./statement.ts";

// Owner-report download section. The statement drafts are embedded as inert JSON and
// saved client-side as Blobs, so the report needs no extra endpoint.
function statementSection(r: SiteResult): { html: string; script: string } {
  let bundle: ReturnType<typeof statementBundle>;
  try {
    bundle = statementBundle(r);
  } catch (error) {
    return {
      html: `<section id="accessibility-statement"><h2>Your accessibility statement</h2><p>Not available for this result: ${escapeHtml(error instanceof Error ? error.message : "unknown error")}.</p></section>`,
      script: "",
    };
  }
  const data = JSON.stringify(bundle).replace(/</g, "\\u003c");
  const options = LAWS.map(
    (law) => `<option value="${law}">${escapeHtml(LAW_LABELS[law])}</option>`,
  ).join("");
  return {
    html: `<section id="accessibility-statement"><h2>Your accessibility statement</h2><p>A draft statement built from this scan’s results: commitment, measures taken, conformance status, known limitations, a feedback placeholder, technical approach and the assessment date and time. It never claims compliance or conformance. Complete the highlighted placeholders and review it before you publish it. The legal notes are informational, not legal advice.</p><label>Legal variant <select id="statement-law">${options}</select></label><p><button id="statement-html" type="button">Download your accessibility statement</button> <button id="statement-md" type="button" class="secondary">Editable Markdown</button></p><p id="statement-status" role="status" class="muted"></p></section>`,
    script: `<script type="application/json" id="statement-data">${data}</script><script>
  (()=>{const S=JSON.parse(document.getElementById('statement-data').textContent);const status=document.getElementById('statement-status');
  const save=(kind)=>{const law=document.getElementById('statement-law').value;const ext=kind==='md'?'md':'html';const body=kind==='md'?S[law].md:S[law].html;const blob=new Blob([body],{type:kind==='md'?'text/markdown;charset=utf-8':'text/html;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='accessibility-statement-'+law+'.'+ext;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='Saved accessibility-statement-'+law+'.'+ext+'. Complete the highlighted placeholders before publishing.';};
  document.getElementById('statement-html').onclick=()=>save('html');document.getElementById('statement-md').onclick=()=>save('md');})();
  </script>`,
  };
}
export const escapeHtml = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function renderReport(
  r: SiteResult,
  options: { controls?: boolean } = {},
): string {
  const h = escapeHtml;
  const statement = statementSection(r);
  const agent =
    r.agentReadiness?.specDigest === digest(r.spec)
      ? r.agentReadiness
      : undefined;
  const audio = (clip: import("./hear.ts").AudioClip, title: string) =>
    `<figure><figcaption><strong>${h(title)}</strong> · ${clip.durationSeconds.toFixed(1)}s</figcaption><svg role="img" aria-label="Audio amplitude waveform" viewBox="0 0 400 64" width="100%" height="64">${clip.waveform.map((v, i) => `<rect x="${i * 5}" y="${32 - Math.max(1, v * 30)}" width="3" height="${Math.max(2, v * 60)}" fill="currentColor"/>`).join("")}</svg><audio id="listen-${title.toLowerCase()}" controls preload="metadata" src="${h(clip.audio)}"></audio><details><summary>Exact tree transcript</summary><pre style="white-space:pre-wrap">${h(title === "Before" ? r.before.reading?.transcript || "" : r.after.reading?.transcript || "")}</pre><a href="${h(clip.transcript)}" download>Download transcript</a> · <a href="${h(clip.audio)}" download>Download audio</a></details></figure>`;
  const panel = r.personaPanel?.specDigest === digest(r.spec) ? r.personaPanel : undefined;
