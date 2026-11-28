# S7 public-site screenshots

20 diverse public targets, serial scans, fresh Playwright contexts, nice priority 15. 16 completed scans: **10 passed, 6 unstable/not judged, 0 combined candidates blocked**. 4 scans deferred/failed. **17 individual candidate operations were rejected** before the final deliverable. Every unjudged result has an empty `spec.ops`; known-unstable untreated controls skip candidate generation. Candidate previews, when any existed before late instability, are confined to the audit browser and restored before closing; none can be approved, exported or served.

Passed scans: 125 → 97 axe rule/node findings in aggregate. Unjudged observations are shown below for transparency and contribute **zero gain in the full 20-target denominator**, never positive gain or an inferred regression. The eval still penalises actual scan failures. Automated findings are not a compliance score.

Previously unstable → judged on the same target set: **1** (https://www.chumbak.com/). The rerun adds early handler observation, known-carousel public pause APIs, and explicit zero-gain/empty-spec handling. These are live sites whose content can vary; this transition count is observational, not proof that every transition was caused solely by freezing. Remaining instability is a real limitation and is prominently withheld, not hidden.



## All twenty outcomes

| Target / category | Axe before → observed after | Gate | Servable ops | Rejected ops | Completed UTC |
| --- | ---: | --- | ---: | ---: | --- |
| https://www.gov.uk/ · Government | 2 → 2 | passed | 0 | 0 | 2026-11-28T19:24:54.052Z |
| https://www.usa.gov/ · Government | 3 → 3 | passed | 0 | 0 | 2026-11-28T19:25:22.913Z |
| https://www.india.gov.in/ · Indian government | — | Deferred / failed: Origin did not return successful HTML after read-only browser-UA retry | 0 | — | See eval.json |
| https://pib.gov.in/ · Indian government | — | Deferred / failed: Origin did not return successful HTML after read-only browser-UA retry | 0 | — | See eval.json |
| https://www.mit.edu/ · University | 2 → 2 | passed | 0 | 0 | 2026-11-28T19:25:40.871Z |
| https://www.stanford.edu/ · University | — | Deferred / failed: Origin did not return successful HTML after read-only browser-UA retry | 0 | — | See eval.json |
| https://www.iitb.ac.in/ · Indian university | 20 → 20 | unstable | 0 | 0 | 2026-11-28T19:26:16.329Z |
| https://wordpress.org/news/ · WordPress/blog | 3 → 3 | passed | 0 | 0 | 2026-11-28T19:26:36.121Z |
| https://kottke.org/ · Blog | 366 → 366 | unstable | 0 | 0 | 2026-11-28T19:27:02.506Z |
| https://www.smashingmagazine.com/ · Magazine | 22 → 9 | passed | 13 | 0 | 2026-11-28T19:27:18.776Z |
| https://www.theguardian.com/international · News | 15 → 15 | passed | 47 | 3 | 2026-11-28T19:27:47.422Z |
| https://www.bbc.com/news · News | 1 → 1 | unstable | 0 | 0 | 2026-11-28T19:28:09.307Z |
| https://indianexpress.com/ · Indian news | 11 → 13 | unstable | 0 | 0 | 2026-11-28T19:28:43.283Z |
| https://www.thehindu.com/ · Indian news | 105 → 105 | unstable | 0 | 6 | 2026-11-28T19:29:09.372Z |
| https://plausible.io/ · SaaS | 30 → 19 | passed | 10 | 5 | 2026-11-28T19:29:27.373Z |
| https://buffer.com/ · SaaS | 2 → 1 | passed | 1 | 0 | 2026-11-28T19:29:47.457Z |
| https://posthog.com/ · SaaS | 87 → 87 | unstable | 0 | 0 | 2026-11-28T19:30:16.649Z |
| https://www.allbirds.com/ · Retail/Shopify | 9 → 9 | passed | 3 | 1 | 2026-11-28T19:30:47.545Z |
| https://bombas.com/ · Retail/Shopify | — | Deferred / failed: robots.txt unavailable (429); scan deferred | 0 | — | See eval.json |
| https://www.chumbak.com/ · Indian retail | 37 → 34 | passed | 3 | 2 | 2026-11-28T19:31:30.109Z |

## Site 1: https://www.smashingmagazine.com/

22 → 9 axe findings; **passed**; scan completed 2026-11-28T19:27:18.776Z.

![Before](site-1-before.png)

![After](site-1-after.png)

## Site 2: https://plausible.io/

30 → 19 axe findings; **passed**; scan completed 2026-11-28T19:29:27.373Z.

![Before](site-2-before.png)

![After](site-2-after.png)

## Site 3: https://buffer.com/

2 → 1 axe findings; **passed**; scan completed 2026-11-28T19:29:47.457Z.

![Before](site-3-before.png)

![After](site-3-after.png)

## Site 4: https://www.theguardian.com/international

15 → 15 axe findings; **passed**; scan completed 2026-11-28T19:27:47.422Z.

![Before](site-4-before.png)

![After](site-4-after.png)

## Site 5: https://www.iitb.ac.in/

20 → 20 axe findings; **unstable**; scan completed 2026-11-28T19:26:16.329Z.

![Before](site-5-before.png)

![After](site-5-after.png)

Full local proof: `/Users/vasu/Desktop/lift-ops/proofs/s7/PROOF.md`. Unjudged snapshots show live observations, contribute zero gain and have no servable ops. Rule changes below the fold may not be visible in the viewport screenshots. OCR/secret review: `secret-review.json`.


## Validation after the upstream S6 integration

Rebased onto `a217584` (S6 reach). Its author-title control repair now shares the observed-handler requirement and per-page cap, avoids duplicate promotion, and withholds a synthesized name if its promotion falls outside the patch budget. The standalone observer also records Window-owned native on* setters. Final validation: **701 unit tests passed, 10 existing skips; typecheck passed; 59 serial Chromium runtime/checkout tests passed**.

An additional five-site integration check passed Smashing Magazine (22→9), Plausible (30→19), Buffer (2→1), and the Guardian (15→15). Chumbak was unstable again and received an empty spec and zero gain. This reinforces the limitation of interpreting live-site transitions causally. The full twenty-target table above is the timestamped earlier run, not a claim that this retail target is consistently stable.

Logs: `unit-rebased-final.json`, `unit-rebased-final.log`, `browser-final.log`, `integration/eval.json`. The exact pre-rebase evaluation source is retained as `evaluation-source.tar` and `final-source-manifest.json`. `artifact-validation.json` verifies empty unjudged specs, zero gain, full-denominator scoring, and no newly failing axe nodes on passed candidates.

Contrast rejection strings describe the rendered ratio backstop. A standalone `contrast` operation is never emitted; repairs use typed `injectCSS` from the shared operation vocabulary.


## S5 merge and runtime distribution validation

Validated 2026-11-28T20:09:54.728990+00:00. Merged main `51902b3401801445a24cdbf6d2026312ccdf3030` into
`lift/s7-generalise`, retaining the orchestrator's export/evolution fixes at `7844800`.
The extracted `fixer/rules.ts` and `fixer/dom.ts` now carry the S7 guards for all
consumers; S5 agent-readiness hooks and owner report scores remain intact.

Runtime distribution uses a shared module manifest for explicit copies/routes.
The import-closure test checks actual plain/Shopify/WordPress exports, passport
esbuild inputs, audit/evolution routes, Worker assets and selfhost runtime serving.
Local/skill serving uses the shared runtime path resolver/whole directory.
The built passport loads its separate passive observer in MAIN world at
document_start; Chromium proves it runs before the first origin script.
Its isolated repair engine conservatively skips unobserved page-world handlers.
Owner export recipes also load the observer early; a theme's earlier hardcoded
scripts or late installation still limit observation.

| Claim | Evidence | Timestamp / inspection |
| --- | --- | --- |
| Full units: 719 passed, 10 existing skips, zero failures | `merge-unit-final.json`, `merge-unit-final.log` | 2026-11-28T20:09:54.728990+00:00; includes all 17 S5 passport/agent-readiness tests and the runtime distribution test |
| Runtime/checkout and evolution: 62 passed, one worker | `merge-browser-recheck.log` | 2026-11-28T20:09:54.728990+00:00; 59 runtime/checkout plus 3 evolution cases |
| Typecheck and production extension build pass | `merge-validation.json` | 2026-11-28T20:09:54.728990+00:00; `npm run typecheck`, `npm run passport:build` |

The first Chromium run had 61 passes and one obsolete evolution assertion: it
expected raw checkbox-role promotion to be runtime-valid. Updated that test to
assert the stronger runtime rejection and separately prove axe rejects a
runtime-accepted invalid ARIA attribute. No guard was weakened. The complete
62-case recheck passed; `merge-browser-final.log` retains the initial failure.
No public-site rescans were required for this merge validation; the earlier
timestamped training results and unjudged limitations above remain unchanged.


## CI e2e follow-up: Worker application ordering and both gate layers

Validated 2026-11-28T20:24:32.393943+00:00. The real Worker reproduction showed the first apply at
`readyState=interactive`, with the early observer present but no Place order click
listener yet. Runtime rejected `ops[12] click affordance required`. After the
origin module executed, the observer saw its handler and the identical spec passed.
The bootstrap now waits for deferred origin scripts at `DOMContentLoaded` before
applying; runtime guards and the existing 15-second assertion timeout are unchanged.
A regression test holds the origin module request and verifies no apply attempt
until the module is released, then checks successful treatment.

The orchestrator test now proves both layers independently: the rendered contrast
decrease is runtime-rejected, and a separate runtime-accepted invalid `aria-required`
on a paragraph is rejected by axe (`aria-allowed-attr`). The self-hosted flow's
canary expectation and current docs now describe that stronger runtime contract.

| Claim | File | Timestamp / inspection |
| --- | --- | --- |
| Worker treatment applies and the repaired checkout is visible | [screenshot](worker-treatment.png) | 2026-11-28T20:18:15Z; unmodified Worker-proxied page, empty labelled fields and Place order button; OCR/secret review in `worker-treatment-review.json` |
| Actual failure and cause reproduced | `ci-edge-red.log`, `ci-edge-order-red.log`, `ci-fix-diagnosis.json` | 2026-11-28T20:24:32.393943+00:00; initial handler false, later true, identical spec then accepted |
| Edge file and both-layer gate test pass | `ci-edge-gate-green.log` | 2026-11-28T20:24:32.393943+00:00; 16 passed, site project, one worker |
| Full e2e passes | `ci-full-e2e-clean.log` | 2026-11-28T20:24:32.393943+00:00; 167 passed, 15 skipped, one worker |
| Complete L3 v2 suite passes | `ci-l3-v2.log` | 2026-11-28T20:24:32.393943+00:00; 5 passed, one worker |
| Focused edge/mutator units and typecheck pass | `ci-focused-unit.json`, `ci-fix-validation.json` | 2026-11-28T20:24:32.393943+00:00; 72 passed, maxWorkers 2; typecheck exit 0 |

The first full local run recorded 167 passes, 14 skips and one environment failure:
this machine's Cloud credentials had activated the optional self-hosted flow, whose
loopback guard refused the non-loopback URL before any orchestration. The clean full
run suppressed `FLAGSMITH_ADMIN_API_TOKEN`, `FLAGSMITH_ENVIRONMENT_KEY` and
`FLAGSMITH_PROJECT_ID` for that process only. No shared env file was changed and no
guard was bypassed. That optional flow is skipped in the successful run; this is not
a claim of completing a live self-hosted experiment. The original failure log is
retained as `ci-full-e2e.log`. All owned test servers were closed afterwards.
