# Agent readiness and deploy guard

## Agent-ready score

```sh
nice -n 15 npm run eval:s5 -- --tasks scripts/s5/tasks.json \
  --config scripts/s5/config.json --out artifacts/agent-readiness

nice -n 15 npm run lift -- agent-ready --tasks your-tasks.json \
  --result artifacts/your-scan/result.json --config your-config.json
```

The second command selects tasks matching the scan URL, measures **that exact spec**, attaches the evidence and spec digest, and regenerates `fixer/report.ts`'s owner report. Changing the spec invalidates the displayed score. Unmeasured reports say **Not measured**, rather than converting element counts into a journey score.

A task manifest states the URL, accessible roles/labels, actions and outcome assertions. Actions use **only `getByRole` and `getByLabel`**, with exact accessible names, and never fall back to CSS, XPath, coordinates or `getByText`. The runner can fill/check/click only when the manifest explicitly marks a loopback demo.

On public pages it may open HTTP(S) links or observe accessible elements/text; non-GET/HEAD requests, downloads and script links are blocked. Form entries use synthetic data only on loopback. Repair computation may inspect DOM/CSS; the task agent may not use it to locate an action target.

The score is completed named tasks / attempted tasks, before and after gated Lift repairs. The isolated Chromium audit bypasses CSP to measure the repaired tree; it does not prove that a production injector can run on that site. Task screenshots are saved beside the score for diagnosis. A failure remains a failure. It does not certify all journeys, all agents, screen readers or WCAG compliance.

An accessible interface can help both assistive technology and AI agents, but the same task outcome is not proof of identical experiences.

The included five-task evaluation has **1/5 before, 3/5 after**: both local checkouts fail before and complete after; W3C Contact completes both times; Books reaches the detail page but does not locate the named basket button, and Python Contact does not complete, in both conditions. The Northline checkout uses the already-existing owner-supplied `runtime/checkout-treatment.json`; Meadow uses automatic shared rules.

These two repair sources are labelled separately. This is a small explicit benchmark, not a generalisation claim. `scripts/s5/tasks.json` is task data, not repair logic.

`npm run s5:proof -- agent` captures independent, uncut before/after recordings and evaluates public read-only tasks. The final side-by-side video freezes the shorter before recording at its actual final frame, labelled in the evidence manifest. `scripts/s5/report-proof.ts` invokes the real CLI attachment path and captures the owner score.

## Deploy guard

Start with a gated `lift scan` result approved through the existing owner report. Keep the report service stopped while the guard owns that same flag; stop guard before approving a replacement baseline.

```sh
nice -n 15 npm run lift -- guard https://your-site.example/page \
  --baseline artifacts/scan/result.json --approval artifacts/scan/approval.json \
  --config your-config.json --interval 60000 --out artifacts/guard
```

`--interval` is milliseconds (minimum 10,000). It is the idle delay **after** each sequential scan, so detection latency includes scan/network time. Default 60 seconds aims at minutes, without a hard SLA. SIGINT/SIGTERM finish the current bounded scan, close its browser and stop. Scans use rule-only generation: no Gemini, Ollama inference or OCR.

The approved baseline is retained until the owner supplies a replacement result and receipt. New axe rule/node failures, removed accessible labels, and a contrast ratio falling below WCAG text thresholds trigger an alert. The existing watchdog also rechecks the approved spec's runtime, axe, task and visual safety gates.

Unsafe approved fixes are rolled back through the existing owner flag, verified at 0%, and the receipt is revoked. Scan/service errors attempt the same rollback; inability to reach Flagsmith is explicitly reported as **rollback unavailable**, never success.

The watcher holds that same flag at 0%, computes and gates new fixes on the changed page, and writes `candidate/result.json`, `candidate/spec.json`, `candidate/report.html`, a timestamped `index.html`, `events.json`, and `alert.txt` (email-ready text; no email sent). It does not automatically approve a replacement spec or change the approved baseline. Live 0% state is required before it generates a replacement.

For an existing **local** Worker preview, add both `--edge-config /path/wrangler.toml --edge-state /path/state`. A passed candidate replaces the same spec key in local KV with `wrangler kv key put --local`; no new flag is created. It stays at 0% for owner review. Without these arguments, the candidate is only prepared on disk. Public Worker/KV deployment remains a separate owner-authorised operation.

The watcher must stay running; when stopped it cannot monitor future deploys. It cannot repair everything, distinguish every legitimate redesign from a regression, see authenticated states, or guarantee a specific response time during outages.

`npm run s5:proof -- guard` uses a local two-deploy shop on :4201 and the shared self-hosted Flagsmith instance. Revision 2 removes an approved navigation target, a form label, and lowers contrast. The recording shows actual watchdog rollback, regression detection, two gated repairs, local KV staging at 0%, repaired candidate preview, and the timestamped owner alert. It resets its dedicated flag to 0% and closes its resources.

## Tunables, verification and evidence

`fixer/config.json` is the shared JSON tuning surface (element/patch budgets, contrast/target size, navigation/settle timing and safety gates). `scripts/s5/config.json` is a rule-only local-demo override. Passport uses the same defaults at build time; edit the shared config and rebuild to change its budgets. `scripts/s5/tasks.json` is the explicit task benchmark. The guard interval and local KV paths are CLI tunables.

There is no separate model server.

```sh
nice -n 15 npm run typecheck
nice -n 15 npx vitest run --maxWorkers=2
nice -n 15 npm run passport:build
nice -n 15 npm run eval:s5 -- --tasks your-tasks.json --config your-config.json
```

The eval prints one JSON score object (`before`, `after`, `total`, task-level outcomes and scope). These are task checks, not conversion measurements. Only the loopback checkout data are synthetic. See the [evidence index](evidence/README.md#visitor-preferences-and-agent-tasks) for recordings, outcomes and scan results.

The measured reading override follows [W3C text-spacing guidance](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html); this is an override capability, not a claim that sites must use these values by default. Open shadow roots are covered by the presentation controller; closed roots and cross-origin frames remain inaccessible.

JS-driven canvas motion, arbitrary application timers and future SPA replacements still need site cooperation or a refresh. The proof reports absent media as absent, not as a successful pause.
