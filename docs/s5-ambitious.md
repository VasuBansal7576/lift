# Accessibility Passport, Agent-ready score and Deploy guard

These features reuse the existing fixer rules, declarative runtime, L3 responses, axe gate, OwnerFlag and live recheck watchdog. Rule extraction into `fixer/dom.ts` and `fixer/rules.ts` does not change existing scan behaviour. No hostname or demo selector branches exist in the repair or score implementations.

## Accessibility Passport (unpacked Chrome MV3)

```sh
npm ci
npm run passport:build
```

Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose `dist/passport/`. Open Accessibility Passport, choose needs, then Save. Existing HTTP(S) pages update without a reload. No build server is needed. The complete runtime, deterministic fixer and axe are bundled; no remote code, model, account or API key is used.

Needs are stored only in `chrome.storage.local`. Passport scales each text element from its original computed size by 1.25 (including px and inline-important author styles), supplies WCAG 1.4.12 override spacing (1.5× line, 2× paragraph, 0.12em letter, 0.16em word), promotes inline links to minimum 44×44 targets, uses a 3px two-colour focus indicator, pauses CSS/Web Animations and autoplay, and supplies high/soft contrast, local plain-language reading aid, reading spacing/line focus/read-aloud, and stronger keyboard focus. It never reads field values into scan evidence. All repair generation is in-page. The reading aid copies an excerpt and replaces a small vocabulary locally; it is **not AI summarisation, translation or a guarantee of easier comprehension**. Original text remains available.

Generated operations are tested incrementally in combination against the existing runtime guards. Whole-page axe WCAG A/AA gates compare node identities before/after repairs and before/after preferences. New failures undo the transaction. There is also an explicit Undo for this page. Saved changes, disable and reset take effect in existing pages; transactions are serialised and undone before reapplying. Preferences may be skipped if their gate fails. A strict page script/style CSP is respected, even though Chromium permits some privileged extension operations; a fixed, packaged MAIN-world inline probe tests the page's actual policy. CSP rejection leaves the original page. Browser-internal pages, extension stores, closed shadow trees and cross-origin frames are outside this version's scope. New SPA content is not continuously rescanned; refresh to recompute repairs.

Sharing is **off by default**. With explicit opt-in, Lift-enabled pages may receive the seven needs as transient Flagsmith traits through either:

- A same-origin proxy declared as `<meta name="lift-passport-proxy" content="/your-proxy">` (the owner supplies the proxy), or
- Existing L3 v2's `#lift-l3-config` JSON with `flagsmithApiUrl` and its **public client** `flagsmithEnvironmentKey`.

Only transient needs and a random, memory-only document identity are sent. Every trait and the root identity request has `transient: true`; no cookies or persistent SDK identity are used. This opt-in is an explicit exception to local-only storage, explained in the popup. A site owner can observe applied adaptations, as with any page-level accessibility changes. There is no claim that extension needs are hidden from the visited page.

`npm run s5:proof -- passport` records fresh profiles on Books to Scrape, Python.org, W3C and GitHub (CSP rejection). `nice -n 15 npx tsx scripts/s5/session-proof.ts` proves a real self-hosted transient evaluation with no matching persistent identity and shows the local reading aid. No real-site form is submitted. The revised proof, `nice -n 15 npx tsx scripts/s5/preferences-proof.ts`, records the same public pages off → on → off with a live, labelled measurement readout; `scripts/s5/capture-snapshots.ts` saves anonymous public DOM and author CSS for deterministic offline snapshot regression tests. Snapshots retain source URLs, capture times and SHA256 digests. Tests also cover inline-important CSS, open shadow roots, real WAAPI/MediaStream pause and exact computed-style restoration.

## Agent-ready score

```sh
nice -n 15 npm run eval:s5 -- --tasks scripts/s5/tasks.json \
  --config scripts/s5/config.json --out artifacts/agent-readiness

nice -n 15 npm run lift -- agent-ready --tasks your-tasks.json \
  --result artifacts/your-scan/result.json --config your-config.json
```

The second command selects tasks matching the scan URL, measures **that exact spec**, attaches the evidence and spec digest, and regenerates `fixer/report.ts`'s owner report. Changing the spec invalidates the displayed score. Unmeasured reports say **Not measured**, rather than converting element counts into a journey score.

A task manifest states the URL, accessible roles/labels, actions and outcome assertions. Actions use **only `getByRole` and `getByLabel`**, with exact accessible names, and never fall back to CSS, XPath, coordinates or `getByText`. The runner can fill/check/click only when the manifest explicitly marks a loopback demo. On public pages it may open HTTP(S) links or observe accessible elements/text; non-GET/HEAD requests, downloads and script links are blocked. Form entries use synthetic data only on loopback. Repair computation may inspect DOM/CSS; the task agent may not use it to locate an action target.

The score is completed named tasks / attempted tasks, before and after gated Lift repairs. The isolated Chromium audit bypasses CSP to measure the repaired tree; it does not prove that a production injector can run on that site. Task screenshots are saved beside the score for diagnosis. A failure remains a failure. It does not certify all journeys, all agents, screen readers or WCAG compliance. An accessible interface can help both assistive technology and AI agents, but the same task outcome is not proof of identical experiences.

The included five-task evaluation has **1/5 before, 3/5 after**: both local checkouts fail before and complete after; W3C Contact completes both times; Books reaches the detail page but does not locate the named basket button, and Python Contact does not complete, in both conditions. The Northline checkout uses the already-existing owner-supplied `runtime/checkout-treatment.json`; Meadow uses automatic shared rules. These two repair sources are labelled separately. This is a small explicit benchmark, not a generalisation claim. `scripts/s5/tasks.json` is task data, not repair logic.

`npm run s5:proof -- agent` captures independent, uncut before/after recordings and evaluates public read-only tasks. The final side-by-side video freezes the shorter before recording at its actual final frame, labelled in the evidence manifest. `scripts/s5/report-proof.ts` invokes the real CLI attachment path and captures the owner score.

## Deploy guard

Start with a gated `lift scan` result approved through the existing owner report. Keep the report service stopped while the guard owns that same flag; stop guard before approving a replacement baseline.

```sh
nice -n 15 npm run lift -- guard https://your-site.example/page \
  --baseline artifacts/scan/result.json --approval artifacts/scan/approval.json \
  --config your-config.json --interval 60000 --out artifacts/guard
```

`--interval` is milliseconds (minimum 10,000). It is the idle delay **after** each sequential scan, so detection latency includes scan/network time. Default 60 seconds aims at minutes, without a hard SLA. SIGINT/SIGTERM finish the current bounded scan, close its browser and stop. Scans use rule-only generation: no Gemini, Ollama inference or OCR.

The exact approved baseline is retained until the owner supplies a replacement result and receipt. New axe rule/node failures, removed accessible labels, and a contrast ratio falling below WCAG text thresholds trigger an alert. The existing watchdog also rechecks the approved spec's runtime, axe, task and visual safety gates. Unsafe approved fixes are rolled back through the existing owner flag, verified at 0%, and the receipt is revoked. Scan/service errors attempt the same rollback; inability to reach Flagsmith is explicitly reported as **rollback unavailable**, never success.

The watcher holds that same flag at 0%, computes and gates new fixes on the changed page, and writes `candidate/result.json`, `candidate/spec.json`, `candidate/report.html`, a timestamped `index.html`, `events.json`, and `alert.txt` (email-ready text; no email sent). It does not automatically approve a replacement spec or change the approved baseline. Live 0% state is required before it generates a replacement.

For an existing **local** Worker preview, add both `--edge-config /path/wrangler.toml --edge-state /path/state`. A passed candidate replaces the same spec key in local KV with `wrangler kv key put --local`; no new flag is created. It stays at 0% for owner review. Without these arguments, the candidate is only prepared on disk. Public Worker/KV deployment remains a separate owner-authorised operation. The watcher must stay running; when stopped it cannot monitor future deploys. It cannot repair everything, distinguish every legitimate redesign from a regression, see authenticated states, or guarantee a specific response time during outages.

`npm run s5:proof -- guard` uses a local two-deploy shop on :4201 and the shared self-hosted Flagsmith instance. Revision 2 removes an approved navigation target, a form label, and lowers contrast. The recording shows actual watchdog rollback, regression detection, two gated repairs, local KV staging at 0%, repaired candidate preview, and the timestamped owner alert. It resets its dedicated flag to 0% and closes its resources.

## Tunables, verification and evidence

`fixer/config.json` is the shared JSON tuning surface (element/patch budgets, contrast/target size, navigation/settle timing and safety gates). `scripts/s5/config.json` is a rule-only local-demo override. Passport uses the same defaults at build time; edit the shared config and rebuild to change its budgets. `scripts/s5/tasks.json` is the explicit task benchmark. The guard interval and local KV paths are CLI tunables. There is no separate model server.

```sh
nice -n 15 npm run typecheck
nice -n 15 npx vitest run --maxWorkers=2
nice -n 15 npm run passport:build
nice -n 15 npm run eval:s5 -- --tasks your-tasks.json --config your-config.json
```

The eval prints one JSON score object (`before`, `after`, `total`, task-level outcomes and scope). These are not simulated conversions. Only the loopback checkout data are synthetic. Final small evidence is in `recordings/s5/`; the complete local proof ledger, timestamps, raw attempts and OCR scan are at `/Users/vasu/Desktop/lift-ops/proofs/s5/PROOF.md`. No public deployment or merge is part of this branch.

The measured reading override follows [W3C text-spacing guidance](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html); this is an override capability, not a claim that sites must use these values by default. Open shadow roots are covered by the presentation controller; closed roots and cross-origin frames remain inaccessible. JS-driven canvas motion, arbitrary application timers and future SPA replacements still need site cooperation or a refresh. The proof reports absent media as absent, not as a successful pause.
