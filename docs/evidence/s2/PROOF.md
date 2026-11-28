# S2 proof ledger

Latest strict results below supersede every earlier permissive filename run, including the old67→21 W3C result. Descriptive filename/context guesses earn no improvement reward. Model captions have separate provenance and still require factual review. Scans use fresh Playwright profiles, read-only requests and no form submissions/purchases. No public deployment or compliance certification.

| Site | Axe node findings before → after | Semantic-unfixed images | Proof / timestamp |
|---|---|---|---|
| https://www.w3.org/WAI/demos/bad/before/home.html | 67 → 46; gate True | 23 | `ops/s2/final-reviewed/192694711f30/before.png`, `after.png`, `result.json`; 2026-11-28T18:32:53.454Z |
| https://www.berkshirehathaway.com/ | 9 → 8; gate True | 0 | `ops/s2/final-reviewed/27254fd8c7d1/before.png`, `after.png`, `result.json`; 2026-11-28T18:33:09.735Z |
| https://wordpress.org/ | 0 → 0; gate True | 0 | `ops/s2/final-reviewed/39957ed82515/before.png`, `after.png`, `result.json`; 2026-11-28T18:33:46.750Z |
| https://www.gov.uk/ | 2 → 2; gate True | 0 | `ops/s2/final-reviewed/5e18f117bd48/before.png`, `after.png`, `result.json`; 2026-11-28T18:33:24.595Z |
| https://web.mit.edu/ | 2 → 2; gate True | 0 | `ops/s2/final-reviewed/e20cb5e42828/before.png`, `after.png`, `result.json`; 2026-11-28T18:34:21.421Z |
| https://dawn-theme-default.myshopify.com/ | 2 → 2; gate True | 0 | `ops/s2/final-reviewed/ee11317b85ea/before.png`, `after.png`, `result.json`; 2026-11-28T18:34:03.418Z |

Each result includes per-rule/WCAG and overlapping barrier-group counts, visual differences, candidate guard rejections, alt sources/samples, residual reasons and task statuses. `eval.json` is produced by the documented CLI. Zero newly introduced axe violations is required before approval; a passing gate is not full accessibility.

| Claim | File | Timestamp / what to inspect |
|---|---|---|
| Local vision works without cloud quota; same ten crops composed into alt | `local-vision-comparison/report.html`, `samples.json`; portable `docs/evidence/s2/local-vision/` | Ten identical PNG image hashes from four sites; before/after composition and chosen model/context source. Original raw-caption errors remain visible in Before. No new inference for composition. |
| Keyboard and accessibility-tree simulations fail → pass on owned local sample | `local-final/result.json`, its continuous WebM | 2026-11-28T17:14:13Z: four axe findings → zero; both task statuses failed → passed. Read-only identification probes, not a real screen reader or checkout. |
| Live Cloud Flagsmith Approve / Undo from owner report | `owner-approve-undo.mp4` | Continuous54s recording: real failure video first, then Approved100%, then Undone/control; status follows API read-back. |
| Existing Worker serves a real public site | `worker-real-site.mp4`, `worker-state.json` | See recordedAt and exact control/treatment read-back in worker-state.json; local Wrangler only. |
| Native source graduation | `source-export-current/source.patch`, `source-export-current/PR.md`, `source-export-current/git-log.txt`; local repo `source-demo/` | 2026-11-28T18:44:03.936Z: git apply --check succeeded; exported patch committed atca9989c on lift/current-approved-accessibility-repairs. PR body is draft output, not an external source PR. |
| Automatic rollback after source regression | `auto-rollback.png`, `auto-rollback.json` | 2026-11-28T17:38:51Z: owned demo removed approved input target; live watchdog restored0%; independent Flagsmith read-back confirmed. |
| Selected clips scanned for secrets | `secret-scan/report.json` | OCR2fps, one process/thread, strings scan; kept clips only. |

Paths are relative to `ops/s2/` unless absolute or prefixed docs/. Portable selected clips and the source patch are committed. The local VLM was one Moondream model on loopback4148, with serialized image requests and image/model/prompt cache. The owned server is stopped after the runs.

Limits: remaining image descriptions stay UNFIXED when pixels/context are generic, unloaded, too small or rejected. Model source is not human verification. Landmark/region repairs need source restructuring. Keyboard/focus/hover/animation checks are bounded heuristics; tasks identify exposed/visited controls, not whole business journeys. Dynamic pages, CSP, closed shadow roots, guard budgets and model errors can prevent fixes. Worker CPU is a labelled unmeasured estimate. Watchdog rollback requires the local process and reachable Flagsmith. No disabled-tester validation, legal certification, public deploy or external source PR was performed.

Final integration validation after rebase on origin/main62bed50:75 unit files,677 passed,10 skipped; typecheck passed. Source export refreshed from local-current (4 axe findings→0), with active10% admin allocation at export and Undo0% afterward; source-approval.json records this sequence. The kept Worker clip is36.75s; its JSON records actual treatment application and original-state Undo after Cloud propagation.
