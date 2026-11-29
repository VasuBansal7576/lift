import { elementLanguage } from "./languages/core.ts";
import { ownerHeadline } from "../panel/outcome.ts";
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
  const repairLang = (selector: string) => {
    const e = r.before.elements.find((e) => e.selector === selector);
    return e
      ? elementLanguage(e, r.before)
      : r.before.language?.language || r.before.lang || "und";
  };
  const statement = statementSection(r);
  const panel = r.personaPanel?.specDigest === digest(r.spec) ? r.personaPanel : undefined;
  const agent =
    r.agentReadiness?.specDigest === digest(r.spec)
      ? r.agentReadiness
      : undefined;
  const audio = (clip: import("./hear.ts").AudioClip, title: string) =>
    `<figure><figcaption><strong>${h(title)}</strong> · ${clip.durationSeconds.toFixed(1)}s · Voice: ${h(clip.voice)}${clip.languageVoices ? " · " + h([...new Set(clip.languageVoices.map((v) => v.language))].join(", ")) : ""}</figcaption><svg role="img" aria-label="Audio amplitude waveform" viewBox="0 0 400 64" width="100%" height="64">${clip.waveform.map((v, i) => `<rect x="${i * 5}" y="${32 - Math.max(1, v * 30)}" width="3" height="${Math.max(2, v * 60)}" fill="currentColor"/>`).join("")}</svg><audio id="listen-${title.toLowerCase()}" controls preload="metadata" src="${h(clip.audio)}"></audio><details><summary>Exact tree transcript</summary><pre style="white-space:pre-wrap">${clip.segments ? clip.segments.map((s) => `<span lang="${h(s.language)}">${h(s.text)}</span>`).join("; ") : `<span lang="${h(clip.languageVoices?.[0]?.language || "und")}">${h(title === "Before" ? r.before.reading?.transcript || "" : r.after.reading?.transcript || "")}</span>`}</pre><a href="${h(clip.transcript)}" download>Download transcript</a> · <a href="${h(clip.audio)}" download>Download audio</a></details></figure>`;
  const rules = [
    ...new Set([
      ...Object.keys(r.metrics.violations_before),
      ...Object.keys(r.metrics.violations_after),
    ]),
  ];
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lift owner report</title><style>
  :root{font:16px/1.5 system-ui,sans-serif;--lift-ink:#172638;--lift-paper:#f5f8f7;--lift-surface:#fff;--lift-accent:#244c62;--lift-muted:#435965;--lift-line:#8a9b97;color:var(--lift-ink);background:var(--lift-paper);color-scheme:light}*{box-sizing:border-box}body{overflow-wrap:anywhere;max-width:1080px;margin:auto;padding:28px}h1{font-size:clamp(30px,5vw,56px);line-height:1.05;max-width:850px}h2{margin-top:2rem}section{min-width:0;background:var(--lift-surface);border:1px solid #cbd9d4;border-radius:18px;padding:24px;margin:20px 0}p,li{line-height:1.65}table{table-layout:fixed;width:100%;border-collapse:collapse}th,td{overflow-wrap:anywhere;text-align:left;padding:10px;border-bottom:1px solid #ccd8d3}button{font:inherit;padding:14px 20px;border-radius:10px;border:2px solid var(--lift-accent);background:var(--lift-accent);color:white;cursor:pointer;margin:5px}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #002b91;outline-offset:3px}button.secondary{background:var(--lift-surface);color:var(--lift-accent)}button:disabled{opacity:.6;cursor:wait}img,video{max-width:100%;border-radius:10px}label{display:inline-block;margin:8px}input{display:block;width:150px;font:inherit;padding:10px}code{overflow-wrap:anywhere}.muted{color:var(--lift-muted)}.badge{display:inline-block;background:#d9f6e8;padding:8px 14px;border-radius:30px}.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}.url{overflow-wrap:anywhere}summary{cursor:pointer}figure{margin:0;min-width:0}button{max-width:100%;overflow-wrap:anywhere;min-height:44px;touch-action:manipulation}input{max-width:100%;background:var(--lift-surface);color:var(--lift-ink);border:1px solid var(--lift-line)}a{color:var(--lift-accent)}
  @media(max-width:600px){body{padding:12px}section{padding:14px}th,td{padding:6px}label{max-width:100%}}
  @media(prefers-color-scheme:dark){:root{--lift-ink:#eef5f3;--lift-paper:#111e25;--lift-surface:#192c35;--lift-accent:#b3dcf2;--lift-muted:#bbcfc8;--lift-line:#78968e;color-scheme:dark}button{color:#172638}.badge{background:#214537}button:focus-visible,a:focus-visible,input:focus-visible{outline-color:#ffbf75}}
  </style>
  <body><p class="badge">Lift · owner review · ${panel ? "SIMULATED Persona Panel · " : ""}0% traffic until approval</p><h1>${panel ? h(ownerHeadline(panel.before)) : "Make your next visitor’s path easier."}</h1><p class="url">${h(r.finalUrl)}</p><p>${r.spec.ops.length} guarded repairs prepared · ${h(r.writer)} · scanned ${h(r.scannedAt)}</p>
  ${r.timing ? `<p><strong>${r.gate.passed ? "Gated preview ready" : "Scan finished; rollout withheld"} in ${(r.timing.totalMs / 1000).toFixed(1)} seconds.</strong> ${r.timing.scope === "request" ? "Measured from the local scan request, including browser setup and report creation" : "Measured audit wall time (a supplied batch browser may already be warm)"}, navigation, probes, complete final axe gate, artifacts${r.hear ? " and audio export" : ""}. Network and model time vary.</p>` : ""}
  ${r.hear ? `<section aria-labelledby="hear-title"><h2 id="hear-title">Hear your page</h2><p>${h(r.hear.label)} · macOS say, 300 words per minute. The excerpt follows the real tree's reading order, starting at the first proposed label/image repair when available; roles and names are not invented. This is synthetic speech, not a recording of VoiceOver or a disabled tester.</p><button id="hear-page" aria-expanded="false" aria-controls="hear-clips">Hear your page ▶</button><div id="hear-clips" hidden><div class="pair">${r.hear.before ? audio(r.hear.before, "Before") : "<p>Before audio unavailable: source language or voice could not be verified.</p>"}${r.hear.after ? audio(r.hear.after, "After") : "<p>After audio unavailable: gate, language or installed voice did not permit narration.</p>"}</div></div>${r.hear.unavailable?.length ? `<p>${h(r.hear.unavailable.join("; "))}</p>` : ""}${r.spec.ops.length === 0 ? "<p>No approved repairs in this result. Listen for the page's actual existing structure; no improvement is claimed.</p>" : ""}</section>` : ""}
  ${r.fingerprints ? `<p>${r.fingerprints.hits}/${r.fingerprints.eligible} safe candidate operations matched structural templates from a previously gated library (${r.fingerprints.crossOriginHits} from other origins). Values were rebound from this page's current evidence; ${r.fingerprints.gatedHits} survived this page's full gate. ${r.fingerprints.learnedEntries} new templates learned after this site's gate. A structural match never transfers approval or image semantics.</p>` : ""}
  ${r.native ? `<p>Native edge bundle: ${r.native.gate.passed ? "passed its additional native gate" : "withheld"}. Declarative repairs can arrive in the HTML for the exact gated document and policy. Changed source fails open. Dynamic CSS and unsupported guard-dependent operations remain in the ordinary client route.</p>` : ""}
  ${panel ? panelSection(panel) : ""}
  <section><h2>What we found</h2><p>${r.before.findings.filter((f) => f.source === "axe").length} automated rule/node findings before → ${r.after.findings.filter((f) => f.source === "axe").length} after. These are detected barriers, not a compliance percentage. Humans must still test your main customer journeys.</p><p><strong>${r.gate.passed ? "Ready for owner review" : "Rollout blocked by safety gate"}</strong> ${h(r.gate.reasons.join("; "))}</p><p>Keyboard probe: ${h(r.before.tasks.keyboard.status)} → ${h(r.after.tasks.keyboard.status)}. Accessibility-tree probe: ${h(r.before.tasks.screen_reader.status)} → ${h(r.after.tasks.screen_reader.status)}.</p><details><summary>Exactly what these tasks prove</summary><p>${h(r.after.tasks.keyboard.task)}. ${h(r.after.tasks.screen_reader.task)}. They do not prove purchase completion or compatibility with a real screen reader.</p></details></section>
  <section><h2>Agent-ready score</h2><p>Accessible interfaces can serve assistive technology and AI agents. This score measures explicit tasks using only Playwright accessibility roles and labels; it is not a compliance score or a claim about every agent.</p>${agent ? `<p><strong>${agent.before}/${agent.total} tasks before → ${agent.after}/${agent.total} after Lift</strong> (${Math.round((100 * agent.before) / agent.total)}% → ${Math.round((100 * agent.after) / agent.total)}%).</p><p>Measured ${h(agent.measuredAt)}. ${h(agent.scope)}</p><table><tr><th>Named task</th><th>Before</th><th>After</th></tr>${agent.tasks.map((t) => `<tr><td>${h(t.name)}<br>${h(t.repair)}</td><td>${t.before.success ? "Completed" : "Failed"}</td><td>${t.after.success ? "Completed" : "Failed"}<br>${h(t.after.evidence.at(-1))}</td></tr>`).join("")}</table>` : `<p>Not measured for this exact spec. Run <code>lift agent-ready --tasks tasks.json --result result.json</code>. Element counts and static tree probes do not count as completed journeys.</p>`}</section>
  <section><h2>Watch the customer path</h2><p>The continuous recording includes BEFORE then AFTER. Keyboard-only tabbing and Chromium accessibility-tree announcements are a <strong>simulation of assistive technology</strong>, not a disabled tester or VoiceOver/NVDA. A pass means only the named read-only task completed. No forms were submitted.</p>${r.artifacts.recording ? `<video controls preload="metadata" src="${h(r.artifacts.recording)}"></video>` : "<p>No recording available.</p>"}<div class="pair"><figure><figcaption>Before</figcaption><img src="before.png" alt="Original page before fixes"></figure><figure><figcaption>After</figcaption><img src="after.png" alt="Page with guarded fixes applied"></figure></div></section>
  <section><h2>Review, approve, or undo</h2><p>We start at 0%. Approve moves this dedicated Flagsmith flag to the configured rollout. Undo returns it to control. Public assignment can take seconds to propagate; the Worker keeps the original page until the flag reaches visitors. Each approval re-runs the gate against the live page. The local watchdog repeats the check; a regression automatically returns the flag to control. Keep this local process running for that protection. If the watchdog stops, Flagsmith retains its last setting; Undo remains available on restart.</p><p>If Lift or Flagsmith cannot respond, the Worker serves the original page. CSP or runtime guards can also skip a repair. A local preview is not a public deployment.</p><button id="approve" ${options.controls === false ? "disabled" : ""}>Approve guarded fixes</button><button id="undo" class="secondary" ${options.controls === false ? "disabled" : ""}>Undo · original page</button><p id="status" role="status">${options.controls === false ? "Local preview only. Start instant with --controls, or run lift report result.json, to connect Flagsmith approval controls." : "Open through <code>lift report result.json</code> for local controls."}</p><p>After approval: <code>lift export result.json --out exports</code> to move fixes into your own code.</p></section>
  <section><h2>What could this mean for your business?</h2><p>Illustrative scenario, not measured lost revenue. Enter your monthly traffic, conversion rate and average order value.</p><label>Monthly visitors<input id="traffic" type="number" min="0" value="10000"></label><label>Conversion %<input id="conversion" type="number" min="0" max="100" value="2" step="0.1"></label><label>Average order value<input id="order" type="number" min="0" value="100"></label><label>Barrier impact %<input id="impact" type="number" min="0" max="100" value="25"></label><p id="estimate" role="status"></p><p class="muted">Scenario: visitors × 16% × barrier impact = potentially blocked visits; × conversion rate × order value = potential monthly sales at stake. WHO estimates 1.3 billion people, or 16% globally, experience significant disability. That population share is not a measurement of your audience, and not everyone experiences this barrier. Barrier impact is your assumption.</p><p><a href="https://www.who.int/news-room/fact-sheets/detail/disability-and-health">WHO disability facts</a></p></section>
  <section><h2>Barriers by visitor need</h2><table><tr><th>Barrier group (may overlap)</th><th>Before</th><th>After</th></tr>${Object.entries(
    r.metrics.barriers_before,
  )
    .map(
      ([g, n]) =>
        `<tr><td>${h({ blind_sr: "Blind / screen reader", low_vision: "Low vision", keyboard_motor: "Keyboard / motor", cognitive: "Cognitive / sensory" }[g])}</td><td>${n}</td><td>${r.metrics.barriers_after[g as keyof typeof r.metrics.barriers_after]}</td></tr>`,
    )
    .join(
      "",
    )}</table><details><summary>WCAG rules and extra heuristics</summary><table><tr><th>Rule</th><th>Before</th><th>After</th></tr>${rules.map((rule) => `<tr><td>${h(rule)}</td><td>${r.metrics.violations_before[rule] || 0}</td><td>${r.metrics.violations_after[rule] || 0}</td></tr>`).join("")}</table><p>Heuristics are review suggestions, not conclusive WCAG failures. axe also marked ${r.after.axeIncomplete} rules incomplete. Flash luminance/area, full keyboard traps, cross-origin frames, closed shadow roots, authenticated states and complete journeys need human review.</p></details></section>
  <section><h2>Edge first, then your own code</h2><p>Graduate approved repairs into a git patch or GitHub PR, Shopify theme snippet, WordPress plugin-style output, or plain HTML diff. These are reviewable exports; dynamic theme bindings and keyboard behaviours need developer review. Exported runtime snippets use the same sanitizer and guards. Native source patches list operations requiring manual translation.</p></section>
  <section><h2>Legal exposure, explained carefully</h2><p>Informational, not legal advice. The <a href="https://eur-lex.europa.eu/eli/dir/2019/882/oj">European Accessibility Act</a> applies to covered products and services from 28 June 2025, subject to scope, exemptions and transitional rules. The US <a href="https://www.ada.gov/resources/web-guidance/">ADA web guidance</a> addresses access obligations for covered businesses and public entities. India’s <a href="https://www.indiacode.nic.in/bitstream/123456789/2155/1/a2016-49.pdf">RPwD Act 2016</a> addresses accessibility, including ICT (section 42) and services (section 46). Applicability depends on your organisation and current local rules. This scan and these repairs cannot certify compliance or remove legal exposure.</p></section>
  <section><h2>Alt quality, separate from automated passing</h2><p>${r.altQuality?.needsDescription ?? "Unknown"} images still need a description. Semantic-unfixed total: ${r.altQuality?.semanticUnfixed ?? "Unknown"}. ${r.altQuality?.unverifiedDescriptions ?? "Unknown"} filename/context descriptions are unverified and do not earn a reduction reward in the evaluation score. An axe pass is not proof of a useful or correct description.</p><table><tr><th>Source</th><th>Count</th><th>Sample descriptions</th></tr>${Object.entries(
    r.altQuality?.bySource || {},
  )
    .map(
      ([source, group]) =>
        `<tr><td>${h(source)}</td><td>${group.count}</td><td>${group.samples.map((e) => (e.alt ? `<span lang="${h(repairLang(e.selector))}">${h(e.alt)}</span>` : "(empty alt: decorative)")).join("<br>")}</td></tr>`,
    )
    .join(
      "",
    )}</table><p>Model outputs can be wrong. Caption/context/filename accuracy and decorative decisions require owner or disabled-tester review. Existing alts are outside this generated-alt quality count.</p></section>
  <section><h2>Inspect local model descriptions</h2><p>Actual image crops and captions, including rejected proposals. These are model outputs requiring owner review.</p><div class="pair">${(
    r.visionSamples || []
  )
    .slice(0, 10)
    .map(
      (s) =>
        `<figure><img src="${h(s.image)}" alt="Actual source image crop for quality review"><figcaption>${h(s.source)} · ${s.accepted ? "Prepared for review" : "Rejected: " + h(s.reason)}<br>${h(s.alt || "(no accepted caption)")}</figcaption></figure>`,
    )
    .join("")}</div></section>
  <section><h2>Where each name came from</h2><details><summary>Inspect alt text and labels with their evidence sources</summary><table><tr><th>Value</th><th>Source</th><th>Owner review</th></tr>${(r.patchEvidence || []).map((e) => `<tr><td>${h(e.attribute)}: ${e.value ? `<span lang="${h(repairLang(e.selector))}">${h(e.value)}</span>` : "(decorative: empty alt)"}</td><td>${h(e.source)}</td><td>${e.review ? "Required" : "Recommended"}</td></tr>`).join("")}</table></details></section>
  ${statement.html}
  <section><h2>Still needs attention</h2><table><tr><th>Residual rule</th><th>Count</th><th>Why it remains</th></tr>${(r.residuals || []).map((x) => `<tr><td>${h(x.rule)}</td><td>${x.count}</td><td>${h(x.reason)}</td></tr>`).join("")}</table><ul>${[...r.pending, ...r.rejected].map((x) => `<li>${h(x)}</li>`).join("") || "<li>Automated queue empty. Human journey testing still required.</li>"}</ul><p>Screenshot change: ${(r.metrics.visual_change * 100).toFixed(2)}%. New automated node/rule violations: ${r.metrics.new_violations_introduced}. Worker CPU estimate ${r.metrics.worker_cpu_ms_est}ms is an unmeasured model, not billing telemetry.</p></section>
  <script>
  document.getElementById('hear-page')?.addEventListener('click',()=>{const panel=document.getElementById('hear-clips'),button=document.getElementById('hear-page');panel.hidden=false;button.setAttribute('aria-expanded','true');document.getElementById('listen-before')?.play().catch(()=>{});});
  document.querySelectorAll('audio').forEach(a=>a.addEventListener('play',()=>document.querySelectorAll('audio').forEach(b=>{if(b!==a)b.pause();})));
  const estimate=()=>{const n=id=>Math.max(0,Number(document.getElementById(id).value)||0),v=n('traffic')*.16*Math.min(100,n('impact'))/100;document.getElementById('estimate').textContent=Math.round(v).toLocaleString()+' potentially blocked visits; '+(v*Math.min(100,n('conversion'))/100*n('order')).toLocaleString(undefined,{maximumFractionDigits:0})+' in potential monthly sales (your currency).';};document.querySelectorAll('input').forEach(e=>e.addEventListener('input',estimate));estimate();
  async function act(action){const buttons=[...document.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{const info=await fetch('/api/session',{cache:'no-store'}).then(r=>r.json());const res=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Lift-Token':info.token},body:'{}'});const data=await res.json();document.getElementById('status').textContent=data.message||data.error;if(!res.ok)throw new Error(data.error||'Action failed');}catch(e){document.getElementById('status').textContent=e.message+' · Local controls require the Lift report server.';}finally{buttons.forEach(b=>b.disabled=false);}}document.getElementById('approve').onclick=()=>act('approve');document.getElementById('undo').onclick=()=>act('undo');
  async function refresh(){if(document.getElementById('approve').disabled)return;try{const r=await fetch('/api/session',{cache:'no-store'});if(r.ok){const state=await r.json();document.getElementById('status').textContent=state.message;}}catch{}}${options.controls === false ? "" : "refresh();setInterval(refresh,3000);"}
  </script>${statement.script}</body></html>`;
}
