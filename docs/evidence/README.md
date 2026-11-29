# Evidence

These recordings show the working system. Experiment traffic, persona agents and replayed interaction signals are **SIMULATED**. They do not establish real customer gains, disabled-user benefit or compliance. A passing axe gate covers the tested states and rules only.

Use the linked JSON for exact counts, provider provenance, timestamps and hashes. Clips are continuous unless an edit is described. Film crops and holds have separate source receipts. Approval in the recorded experiment and Guardrail flows comes from a disclosed harness standing in for the owner; it is not human judgment.

## Page repairs

| Observation | Evidence |
| --- | --- |
| The strict six-site evaluation supersedes the earlier permissive filename run, including W3C 67→21. Unverified filename/context alts earn no improvement reward. | [Evaluation](s2/eval.json), [site results](s2/results.json), [targets](s2/targets.txt) |
| W3C BAD: 67→46 axe node findings, 23 semantically unfixed images; Berkshire: 9→8, 0; WordPress: 0→0, 0; GOV.UK: 2→2, 0; MIT: 2→2, 0; Dawn: 2→2, 0. All six gates passed. | [Recorded results](s2/results.json) |
| Ten identical image crops from four sites show raw and composed descriptions with model/context provenance. These are quality probes; they did not overwrite those sites' alts. Wrong colour and underspecific captions remain visible. | [Gallery](s2/local-vision/report.html), [samples](s2/local-vision/samples.json) |
| The owner flow shows failure evidence, approval at 100%, then Undo/control with allocation read-back. | [54-second recording](../../recordings/s2/owner-approve-undo.mp4), [Cloud propagation](s2/flag-delivery.json) |
| A local Worker serves a real public origin and restores its original state after Cloud propagation. | [36.75-second recording](../../recordings/s2/worker-real-site.mp4), [read-back](s2/worker-state.json) |
| The source patch passed `git apply --check` and was committed in an owned local sample at `ca9989c`; export had active 10% allocation, then Undo returned it to 0%. No external source PR was published. | [Patch](s2/source-demo.patch), [approval](s2/source-approval.json), [commit](s2/source-git-log.txt) |
| A removed approved input target triggered the running watchdog and a verified rollback to 0%. | [Read-back](s2/auto-rollback.json) |
| Twenty public targets produced 16 completed scans: 10 passed, 6 unstable/not judged; 4 failed/deferred. Passed findings were 125→97; 17 individual operations were rejected, with 0 combined candidates blocked. Unjudged specs are empty and earn zero gain. | [All outcomes and images](README.md#page-repairs) |
| An independent private 16-site check reported new violations 24→0 and gate failures 5→1. Ordinary-site findings changed 152→144, 53→49 and 105→103. This is a supplied private evaluation summary, not a published benchmark or guarantee. | [Film claim provenance](../../video-v2/evidence/claims.json) |
| The Worker waits for deferred origin modules before applying a guarded spec; the actual repaired checkout is visible. | [Worker screenshot](../../recordings/s7/worker-treatment.png) |
| The same-control duplicate rule cleared a redundant `Multi-Color` alt on a Nike India filter icon. It does not describe all product photos. | [Measured receipt](../../recordings/s8/redundant-alt-receipt.png) |
| Selected repair clips were scanned with OCR and strings; sampling does not inspect every frame. | [Clip scan](s2/clip-secret-scan.json) |

## Preview timing and native delivery

| Observation | Evidence |
| --- | --- |
| Eight public training URLs: six completed/passed, two failed. Baseline median/p90 21.47s/23.60s became 19.00s/26.06s: median improved about 11.5%, p90 regressed. Eight full axe passes remained; there were no model calls. | [Protocol and stage times](../how-it-works.md#hear-your-page), [baseline](s11-speed-baseline.json), [final](s11-speed-final.json) |
| Structural reuse matched 0/5 eligible barriers in the first holdout, then 1/7 (14.3%) in a fresh revised holdout. No defensible latency gain; reuse and learning default off. | [Protocol and both results](../how-it-works.md#hear-your-page), [v1](s11-reuse-v1.json), [v2](s11-reuse-v2.json), [frozen library](s11-library-v2.json) |
| The actual workerd Worker delivered three native operations and zero client operations on an owned LOCAL SYNTHETIC SAMPLE using real self-hosted Flagsmith. JavaScript-disabled names changed to Email address / Continue to details; Undo to 0% was independently verified. | [Contract and measurement](../how-it-works.md#native-delivery), [video](../../recordings/s11/native-real-selfhost-js-disabled.webm), [raw measurement](s11-native-initial.json) |
| Cold authoring 7,456.83ms plus native preparation 6,613.83ms is distinct from warm delivery: 20 responses, median 20.32ms, p90 37.11ms, one 287.77ms outlier. The 367× ratio compares author-once with delivery, not a new-site gate or production guarantee. | [Raw measurement](s11-native-initial.json), [scope](../how-it-works.md#native-delivery) |
| Flagsmith: 32→6 findings, 26 operations; first findings 5.675s, request 25.111s, UI 25.436s. Listen at video 26.762s and 43.791s. `flagsmith api` is URL-derived and needs review. | [Continuous video](../../recordings/s11/www.flagsmith.com-instant.webm), [timeline](../../recordings/s11/www.flagsmith.com-timeline.json) |
| SQLite: 27→25 findings, two names; first findings 6.991s, request 21.195s, UI 21.424s. Listen at 22.833s and 43.127s. It is public training; excerpt-tail changes are not repairs. | [Video](../../recordings/s11/www.sqlite.org-instant.webm), [timeline](../../recordings/s11/www.sqlite.org-timeline.json) |
| Flagsmith Docs: 16→16 findings, zero operations; first findings 3.421s, request 15.150s, UI 15.348s. Listen at 16.635s and 37.166s. No repair improvement. | [Video](../../recordings/s11/docs.flagsmith.com-instant.webm), [timeline](../../recordings/s11/docs.flagsmith.com-timeline.json) |
| WeMakeDevs: 2→2 findings, zero operations; first findings 6.544s, request 43.369s, UI 43.530s. Listen at 44.880s and 64.042s. The rotating heading changed naturally, not through Lift. | [Video](../../recordings/s11/www.wemakedevs.org-instant.webm), [timeline](../../recordings/s11/www.wemakedevs.org-timeline.json) |
| Audio uses actual CDP accessibility-tree strings, read by Samantha at 300wpm. Silent browser videos and separate WAVs use machine-recorded playback times; this is not VoiceOver. | [Public-page scope](README.md#preview-timing-and-native-delivery), [before audio](../../recordings/s11/www.flagsmith.com-before-listen.wav), [after audio](../../recordings/s11/www.flagsmith.com-after-listen.wav) |
| Five clips passed sampled scans: 516 frames plus screenshots/transcripts, zero key/email hits. The associated implementation checks passed 266 tests across 20 files and typecheck. | [Scan metadata](../../recordings/s11/media-secret-scan.json), [tests](../../recordings/s11/tests.log.txt), [typecheck](../../recordings/s11/typecheck.log.txt) |

## Gated evolution

| Observation | Evidence |
| --- | --- |
| A separate Gemini run produced ten real drafts, with one pass and nine runtime rejections. Rejected cards retain the original page. | [Grid](../../recordings/s3/gemini-ten-drafts.png), [review](../../recordings/s3/gemini-review.webm) |
| A runtime-valid canary failed axe for missing `aria-checked` before traffic; it was never eligible for traffic. | [Gate](../../recordings/s3/gemini-gate.png) |
| Three generations retain actual parents, deduplicated offspring and champion control. The run is hybrid Gemini/inherited/template fallback. | [Lineage](../../recordings/s3/three-generations.png), [review](../../recordings/s3/three-generation-review.webm) |
| Experiments 1739/1744/1748 each have 800 unique attempts, with warehouse counts and conversions matching exactly. G1/G2/G3 had 7/3/6 eligible challengers plus control: 2,400 attempts total. G2/G3 were inconclusive. | [Inference audit](../../recordings/s3/inference-audit.json) |
| The G3 Cloud screenshot is an intermediate 685-identity view; it does not replace the final 800-attempt audit. | [Running](../../recordings/s3/cloud-running.png), [analysis](../../recordings/s3/cloud-analysis.png) |
| Exact `APPROVE 1739` and actual rollout appear at 00:07–00:22. The final timing line in the original video is wrong: it measures approval only, 21.5s against a 115-minute estimate. The recording remains unedited. | [Uncut approval](../../recordings/s3/approve.mp4), [score](../../recordings/s3/score.json) |
| Experiment 1739 completed with template-fallback `g1-v7` at 100%, control 0%; +72.3% SIMULATED lift, >99% chance, 95% interval [42.4%, 102.2%]. | [Completed](../../recordings/s3/cloud-completed.png), [allocation](../../recordings/s3/cloud-allocation.png), [API](../../recordings/s3/rollout-api.json) |
| The full lifecycle took 40.5 minutes. The itemised manual estimate is 425 minutes; 384.5 minutes is an estimated difference, not timed human work. The saved timeline uses the accepted completed state. | [Score](../../recordings/s3/score.json), [timeline source](../../recordings/s8/timeline-source.json), [timeline](../../recordings/s8/timeline-restored.png) |
| Request count 4 covers only the read-only resume; an earlier recovery counted 629. Historical totals are not reconstructed. G2 recovered 614 observations and G3 recovered 254; only unfinished identities received new attempts. | [Score and scope](../../recordings/s3/score.json), [inference audit](../../recordings/s3/inference-audit.json) |
| All arms shared keep rate 0.9; observed tasks determine completion. The recorded cohort preserves `run-id-v0`; new draws use seed+generation. Seventy-two sampled media frames had zero credential/email hits. | [Scan report](../../recordings/s3/scan-report.json), [runner contract](../how-it-works.md#gated-evolution) |

## Session support

All signal replays below are SIMULATED and enter the normal detector. Real Flagsmith evaluations return the responses. Earlier need clips predate the flow-banner correction; use the banner clip for the current layout.

| Observation | Evidence |
| --- | --- |
| Overload enters at about 00:02, calms the page and exits after its hold when the stimulus stops. | [Overload](../../recordings/s4/overload.mp4) |
| Reading support includes glossary, line focus, read-aloud and an optional summary; summary requested around 00:20, Undo around 00:43. This capture used one successful 2.5-flash request; later config uses Gemma4 with labelled fallback. | [Reading](../../recordings/s4/reading.mp4) |
| Motor need has its own trait and segment; jitter replay enters around 00:03, then Undo restores the page. | [Motor](../../recordings/s4/motor-difficulty.mp4) |
| Time pressure freezes the displayed timer and removes marked urgency around 00:03. Remote deadlines still need host cooperation. | [Time pressure](../../recordings/s4/time-pressure.mp4) |
| Tab-return/rereading replay activates a recap around 00:06; overlapping reading/time states are visible, then Undo. | [Lost/memory](../../recordings/s4/lost-memory.mp4) |
| Two real invalid submits trigger guided help around 00:03, step controls around 00:07 and Undo around 00:09. No reservation is submitted. | [Form help](../../recordings/s4/form-struggle.mp4) |
| The wrapping flow banner reserves space and leaves keyboard focus visible. A 320px viewport with 18px text doubled to 36px still fits. Live-region semantics are not recorded screen-reader audio. | [Banner](../../recordings/s4/banner.mp4), [320px/200%](../../recordings/s4/banner-320-200.png) |
| An unreachable Flagsmith endpoint leaves the sidebar original even when the local overload state is true. | [Offline](../../recordings/s4/offline.mp4) |
| A public Bootstrap carousel pauses through the local Worker; target indicators visibly grow and restore on Escape. Displayed height 46→128→46px, unscaled 23→64→23px. | [Carousel](../../recordings/s4/carousel.mp4), [targets](../../recordings/s4/targets.mp4) |
| A real MDN article receives reading support through the local Worker and Undo around 00:05. Direct IANA/MDN injection was CSP-blocked; Gutenberg maintenance and Example Domain smoke tests do not count as response coverage. | [MDN](../../recordings/s4/mdn.mp4), [support limits](../how-it-works.md#session-support) |
| Experiment 1742 allocates native Control 50%, calm 50%, unused original 0%. The valid 160-attempt cohort completed control 19/78 versus calm 82/82: chance 0.9999172687671012, lift +310.5%, 95% interval [148.9%, 472.1%]. No automatic rollout. | [Raw results](../../recordings/s4/results-valid.json), [Cloud](../../recordings/s4/cloud-inference.png), [overview](../../recordings/s4/cloud-inference-overview.png) |
| Ninety earlier JSON-keyed exposures remain excluded, with null inference. UI enrollment 250 includes them. Valid abandonment is 59/78 versus 0/82; inference is unavailable because each arm needs five occurrence conversions. All 41 event batches returned HTTP 202. | [Exposure outcomes](../../recordings/s4/experiment-valid-exposures.json), [summary](../../recordings/s4/valid-cohort-summary.json), [SDK correction](../how-it-works.md#session-support) |
| Native Cloud segment and enabled-flag override target the coarse overload trait. Transient state does not create persistent identity rows in the checked Cloud/OSS calls; raw responses are retained privately. | [Segment](../../recordings/s4/cloud-segment.png), [override](../../recordings/s4/cloud-flag-override.png) |
| Detector tuning improved 89.96→93.59 on held-out SIMULATED traces from the same generator, with zero measured false positives and flaps. It does not establish human benefit. | [Tuning protocol and all metrics](README.md#detector-tuning) |
| Twelve kept clips and seven screenshots passed sampled OCR/strings checks. | [Media scan](../../recordings/s4/media-scan.json) |

## Visitor preferences and agent tasks

| Observation | Evidence |
| --- | --- |
| The passport popup has labels and visible focus, with zero axe violations in its tested state. | [Popup](../../recordings/s5/passport-popup.png), [axe](../../recordings/s5/popup-axe.json) |
| Same-page off→on→off changes text 14→17.5px on Books, 15→18.75px on Python and 16→20px on W3C; sampled paragraphs meet 1.25×. Target counts/minima are 4/55.4×44.0px, 148/44.0×44.0px and 48/44.0×44.0px. | [Continuous recording](../../recordings/s5/preferences-v2/passport-off-on-off.webm), [all measurements](../../recordings/s5/preferences-v2/measurements.json) |
| All three pages meet measured override floors: line 1.5×, paragraph 2em, letter 0.12em, word 0.16em; scroll width 1280/1280px, focus ring 3px and black/white contrast 21:1. These are override measurements, not compliance findings. | [Measurements](../../recordings/s5/preferences-v2/measurements.json), [Python on](../../recordings/s5/preferences-v2/python-on.png), [restored](../../recordings/s5/preferences-v2/python-restored.png) |
| Saved public DOM/CSS snapshots verify restoration; real browser tests cover inline-important styles, open shadows, WAAPI and autoplay MediaStream restoration. Public pages had no autoplay media. | [Python source/hash](../../tests/fixtures/s5-passport/python.json), [W3C source/hash](../../tests/fixtures/s5-passport/w3c.json), [tests](../../tests/unit/s5/preferences-snapshots.test.ts) |
| GitHub's CSP blocked injection safely, with no repair applied. | [Popup](../../recordings/s5/passport-csp-popup.png), [page](../../recordings/s5/passport-github-csp.png) |
| Opt-in session sharing returned HTTP 200 with seven transient traits and no matching persistent self-hosted identity. The reading aid is local text/vocabulary substitution. | [Session](../../recordings/s5/passport-session.png), [read-back](../../recordings/s5/passport-session.json) |
| A five-task benchmark completed 1/5 before and 3/5 after: two local checkouts improve; W3C Contact succeeds both times; Books and Python retain failures. The audit bypasses CSP and does not prove injector availability. | [Before/after checkout](../../recordings/s5/agent-side-by-side.webm), [task results](../../recordings/s5/agent-readiness.json), [public results](../../recordings/s5/public-agent/agent-readiness.json) |
| The owner report binds its measured Meadow score 0/1→1/1 to the exact spec. | [Owner report](../../recordings/s5/agent-owner-score.png) |
| A 10-second local watcher rolled back unsafe approval, gated replacement repairs, staged local KV at 0% and alerted 15.847 seconds after deploy. It requires a running process and reachable Flagsmith. | [Continuous guard](../../recordings/s5/deploy-guard.webm), [events](../../recordings/s5/guard-events.json), [alert](../../recordings/s5/guard-alert.png) |
| Preference recordings and earlier task clips passed sampled secret scans; only exact synthetic test data is allowlisted. | [Preferences scan](../../recordings/s5/preferences-v2/secret-scan.json), [task scan](../../recordings/s5/secret-scan.json) |

## Image questions, text and media

| Observation | Evidence |
| --- | --- |
| Ask image reports 6 wrong answers among 90 describe/text/colour answers on 30 real images, in-sample. Answers remain labelled fallible; colour questions also show an independent whole-image pixel check. | [Guide and eval command](../how-it-works.md#ask-image-and-quick-support), [public-page recording](../../recordings/h1/public-page.webm) |
| Real self-hosted control→easy read→original and generated local captions appear in one roughly 10-second clip. English changes 35→16 words/sentence, approximate Flesch −29.31→72.51; meaning is not certified. | [Recording](../../recordings/s6/easy-read-captions.webm), [English](../../recordings/s6/edge-easy.png) |
| A 32-word local speech sample had two transcription edits, WER 6.25%; public-video accuracy is unmeasured. A real W3C captionless Sintel video receives labelled generated captions around media 00:13. | [Local captions](../../recordings/s6/edge-captions.png), [public video](../../recordings/s6/public-captions.png) |
| The bounded shopping agent fails before repair, then confirms a local checkout. Commands are typed into the shared speech/typed path; physical microphone and audible output are unverified. | [Talk to buy](../../recordings/s6/talk-to-buy.webm), [confirmation](../../recordings/s6/talk-confirmation.png) |
| Hindi remains OFF after meaning errors. A later 16-of-35 passage evaluation had six passes and five quota-unevaluated rows; the rest failed. No bilingual review, Tamil or Bengali support is claimed. | [Meaning gate and limits](../how-it-works.md#text-captions-and-shopping-commands) |
| The 20-target Indian index stayed local: 13 scans, seven unranked due to robots/origin restrictions. Rankings and per-site media remain unpublished. The paid tester network is a design only. | [Index protocol](../how-it-works.md#text-captions-and-shopping-commands), [tester design](../how-it-works.md#text-captions-and-shopping-commands) |

## Persona Panel

These are constrained software agents with bounded perception and search. Unknown means unmeasured, not inaccessible. Motor rates describe seeded pointer trials, not people. Cohorts with different policies/providers are kept separate.

| Observation | Evidence |
| --- | --- |
| Fifteen negative/fixed/plain controls matched expectations. Motor seeds 12–31 completed 0/20 small-target, 20/20 enlarged and 20/20 plain; Wilson 95% intervals 0–16.1% versus 83.9–100%. | [Control summary](../../recordings/s12/controls-verified/summary.json), [negative](../../recordings/s12/controls-verified/tremor/negative/panel.json), [fixed](../../recordings/s12/controls-verified/tremor/fixed/panel.json), [plain](../../recordings/s12/controls-verified/tremor/plain/panel.json) |
| Eight action-boundary, read-only, role-repair and adversarial-ranker checks passed; the wrong ranker can backtrack to an available route. | [Checks](../../recordings/s12/browser-verified/checks.json), [adversarial trace](../../recordings/s12/browser-verified/adversarial-ranker/panel.json) |
| Ten keyboard seeds 100–109 completed with real Qwen ranking and labelled fallbacks. A later replay audit shows the native cart route; Shop remains a nonfocusable span. | [Summary](../../recordings/s12/keyboard-grammar/summary.json), [replay audit](../../recordings/s12/replay-audit/audit.json) |
| Matched owner runs share one gated name patch and 20 seeds. Gemma completes motor 20/20 and cognitive before/after; heuristic motor is 0/20 with cognitive unknown. Low vision is unknown in both; no causal conversion or timing improvement. | [Gemma report](../../recordings/s12/owner-gemma-final/report.html), [heuristic report](../../recordings/s12/owner-heuristic-final/report.html), [all attempt records](../panel.md#current-measured-limits) |
| Heuristic made 240 pointer actions per stage without aiming at the cart/checkout; Gemma used 53 and completed all 20 trials. Targets remained 34×31px and approximately 145×33px. The zero cannot be attributed to size. | [Gemma audit](../../recordings/s12/target-audit-gemma/audit.json), [heuristic audit](../../recordings/s12/target-audit-heuristic/audit.json), [400% view](../../recordings/s12/target-audit-gemma/after-zoom.png) |
| Four read-only public cohorts retain original failures and budget unknowns; later corrected cognitive runs pass all four. Different policies are not pooled. MDN is an explicitly assembled cohort. | [Attempt records and limits](../panel.md#current-measured-limits), [MDN assembly](../../recordings/s12/public-mdn/assembly.json) |
| Eval score 1 is a keyboard-only serialization/journey check, not a five-persona aggregate. Forty-one targeted tests and typecheck passed. | [Eval](../../recordings/s12/eval.json), [targets](../../recordings/s12/eval-targets.json), [config](../../recordings/s12/eval-config.json), [verification](../../recordings/s12/verification.json) |
| Remote vision is opt-in; the recorded report discloses screenshots sent to Google. Traces retain model, fallback and cache provenance. Final runtime policy is `e6eeefb24b27dd46cb0d55469b4a92a29382e1b9`. | [Runtime/privacy contract](../panel.md), [scan manifest](../../recordings/s12/scan-manifest.json) |

## Experiment guardrails

| Observation | Evidence |
| --- | --- |
| Both variants pass axe, but A completes blind/keyboard tasks 1/1 and B 0/1. B's constrained graph is exhausted: blind one state, keyboard two, no unexplored states. | [Scorecard](../../recordings/s13/scorecard.json), [screen](../../recordings/s13/final-scorecard.png), [blind A](../../recordings/s13/blind-A.webm), [blind B](../../recordings/s13/blind-B.webm), [keyboard A](../../recordings/s13/keyboard-A.webm), [keyboard B](../../recordings/s13/keyboard-B.webm) |
| Motor is 20/20 on both; cognitive 1/1 on both; low vision 0/0 with one unknown on each. Every need is `not_enough_data`; the proposal is a safety fallback, not a statistical winner. | [Scorecard](../../recordings/s13/scorecard.json), [proposals](../../recordings/s13/final-proposals.png) |
| One uncut TTY flow refuses the wrong phrase at 00:11.5 and applies the exact hash at 00:20.5. This historical workflow uses an earlier scorecard and disclosed harness approval. | [Flow](../../recordings/s13/guardrail-flow.mp4), [literal terminal output](../../recordings/s13/approval-terminal.txt) |
| A real self-hosted keyboard override serves A 100%, B 0%, preserving the experiment-managed override. The same actual identity gets B without need and A with keyboard need, then completes by Tab/Enter. | [Native routing](../../recordings/s13/native-routing.mp4), [override](../../recordings/s13/final-native-override.png), [evaluation](../../recordings/s13/native-evaluation.json), [all ten identity read-backs](../../recordings/s13/identity-readback.json) |
| An initial partial failure created empty segment 69; a fresh approved repair removed it and verified prior effective state. Recovery compensates only provably owned changes; otherwise it reports exact state/manual undo. | [Repair audit](../../recordings/s13/verified-repair-audit.jsonl) |
| An approved local allocation rehearsal moved experiment 11 B from 0 to 50 points without changing audience/enrollment/priorities. It is not a Thompson-selected winner. | [Allocation audit](../../recordings/s13/native-allocation-audit.jsonl) |
| Cloud compatibility was read-only: 60 flags, 53 multivariate, 24 experiments plus a feature snapshot. Cloud writes were not attempted in this evidence. | [Cloud GET smoke](../../recordings/s13/cloud-readonly.json) |
| Dedicated local resources are feature 62, experiment 11, metric 9, keyboard segment 70 and experiment-managed segment 68. No real events or other flags were changed. | [Apply audit](../../recordings/s13/keyboard-apply-audit.jsonl), [validation](../../recordings/s13/validation.json), [eval](../../recordings/s13/eval.json) |

## Live demo

| Observation | Evidence |
| --- | --- |
| Actual Cloud control→treatment changes ten targets; the X-ray overlay is aria-hidden and leaves the tree byte-identical. Original axe rules 3→0, with zero also under X-ray. | [Walkthrough](../../recordings/s14/live-demo.webm), [control](../../recordings/s14/02-cloud-control.png), [treatment](../../recordings/s14/03-cloud-treatment.png), [build gate](../../demo/live/audio/evidence.json) |
| At 1440×900 the readout sits at y=197–381px with panel scrollTop 0. Repeated cached comparisons leave flag/event requests 6→6, preserving the original evaluation time for five minutes. | [Readout](../../recordings/s14/09-cloud-readout.png), [measurements](../../recordings/s14/revision.json), [responses](../../recordings/s14/live-evaluations.json) |
| Audio durations appear before playback: before 61.631s, after 73.386s, both currentTime 0. The transcript highlights Email and Place order names; speech is synthesized from exact trees. | [Playback](../../recordings/s14/10-audio-playback.png), [interaction](../../recordings/s14/interaction.json), [before tree](../../demo/live/audio/before.txt), [after tree](../../demo/live/audio/after.txt) |
| Consent enables the manual calm demonstration; Undo restores the original decision and removes annotations. A 390px panel is axe-clean. | [Consent](../../recordings/s14/04-calm-consent.png), [calm](../../recordings/s14/05-calm.png), [Undo](../../recordings/s14/06-undo.png), [mobile](../../recordings/s14/07-mobile.png) |
| Keyboard checkout reaches confirmation; the first field is focused programmatically, then typing/Tab/Space/Enter drive the task. Both audio players advance. | [Recording](../../recordings/s14/keyboard-and-audio.webm), [confirmation](../../recordings/s14/11-keyboard-confirmation.png) |
| A local SIMULATED HTTP 429 injection clears treatment and prevents requests during cooldown; it is not an actual Cloud quota incident. | [Failure screen](../../recordings/s14/12-quota-fail-open.png), [eight passing tests](../../recordings/s14/e2e.log.txt) |
| Fresh local Fast 3G emulation painted at 1,296ms against a 10-second target: 1.6Mbps down, 750Kbps up, 562.5ms latency. Public-host performance was unverified in this measurement. | [Cold paint](../../recordings/s14/cold-paint.json) |
| A fresh clone with empty HOME and no keys launched offline with zero remote browser requests. This earlier launcher proof predates the later UI revision. | [Offline](../../recordings/s14/08-fresh-clone-offline.png), [clone result](../../recordings/s14/clean-clone.json) |
| Revised bundle: 24 files, zero secret findings. Media: 35 sampled frames plus scene changes and 13 screenshots, zero findings. Event HTTP delivery is not warehouse-ingestion proof. | [Bundle scan](../../recordings/s14/bundle-secret-scan.json), [media scan](../../recordings/s14/media-secret-scan.json), [demo contract](../how-it-works.md#hear-your-page) |

## Self-hosting and the Agent Skill

| Observation | Evidence |
| --- | --- |
| A separate cold-start project on 8010 executes migrations, polls health, returns HTTP 200 and reports OSS 2.295.2; shared port 8000 remains running. | [Cold start](../../recordings/t3-t4/t3-selfhost-up.mp4), [setup](../self-host.md) |
| A native local UI allocation change reaches treatment for the same visitor. The newer capture types weight at 0.459s, saves at 0.707s, acknowledges at 0.727s and shows treatment at 1.081s. Allocations are restored afterward. | [Original](../../recordings/t3-t4/t3-site-reads-selfhosted-flag.mp4), [newer capture](../../recordings/s8/t3-site-reads-selfhosted-flag.mp4) |
| The complete CLI job gates, creates an experiment, sends 200 SIMULATED identities, reads results, takes disclosed TTY approval, verifies rollout and deletes its recorded stale flag. | [Continuous job](../../recordings/t3-t4/t4-skill-run.mp4), [short cut](../../recordings/launch/t4-review.mp4) |
| A live results dashboard shows completed experiments and actual weights/probabilities; lifecycle grouping separates nine active flags from test/archived/unclassified. | [Dashboard](../../recordings/t3-t4/t3-dashboard.mp4), [grouping](../../recordings/s8/dashboard-grouped.png) |
| Local tidy deleted only IDs 2 and 34 with matching creation provenance, current ID/name and marker. An unproven stale flag stayed. Cloud was not a tidy target. | [Cleanup contract](../self-host.md) |
| PR #16 reduced skill-file token footprint 18.8%. A separate provider-metered Codex job used input 370,897 (355,072 cached), output 782, uncached input+output 16,607. Whole-context usage is distinct from file estimates. | [Comparison](https://github.com/VasuBansal7576/lift/pull/16), [method and limits](../skill.md#measured-usage) |

## Edge runtime and historical fixtures

| Observation | Evidence |
| --- | --- |
| Real self-hosted 2.295.2 headed-browser captures show zero-code repair, UI weight 0→100, fail-open during service stop, and sticky `lift_vid` across reload. `liftwall` is wall time, not Worker CPU. | [Repair](../../recordings/edge/edge-zero-code-fix.mp4), [flag flip](../../recordings/edge/edge-flag-flip.mp4), [fail-open](../../recordings/edge/edge-fail-open.mp4), [identity](../../recordings/edge/edge-sticky.mp4) |
| Phase A's six continuous recorder clips demonstrate control/treatment axe, one keyboard submission, per-node attribution, CSSOM detection, no undo loop and sticky identity. They remain outside Git; Playwright evidence tests are test runs, not substitute videos. | [Recorder and test commands](README.md#edge-runtime-and-historical-fixtures) |
| Historical fixture results use an assumed 70/10/10/10 persona mix, built-in accessibility gains and a pricing arm designed to lose. The median uses seven fixes; it is not measured customer lift. | [Methodology](../how-it-works.md#scan-review-and-export), [dashboard data](../../dashboard/results.json) |

## Submission

The owner confirmed submission on 29 November 2026 at 19:39 IST. The [narrated v3 film](https://youtu.be/bmwSKElfaaY) is uploaded and linked. Track texts: [T1](../submission/T1.md), [T2](../submission/T2.md), [T3](../submission/T3.md), [T4](../submission/T4.md). Personal registration details and form confirmation remain private. Separate track-host uploads and caption-host attachment are not claimed.

## Films

| Observation | Evidence |
| --- | --- |
| The narrated v3 film is the primary submitted version, 2:49.5, with six chapter signposts. V2 remains the music-only fallback; the track cuts are unchanged. | [YouTube](https://youtu.be/bmwSKElfaaY), [review](../../recordings/launch/lift-launch-v3-review.mp4), [captions](../../recordings/launch/lift-launch-v3.vtt), [transcript](../../recordings/launch/lift-launch-v3-transcript.txt), [QA](../../recordings/launch/validation-v3.json) |
| Launch v2 is 179 seconds (2:59), with 24-second Guardrail and seven-second Panel sequences. T1/T2 cuts are 61.5s/65s; T3/T4 retain 53.5s/51s v1 cuts. All are Mix A, exact-tree speech with no narrator. | [Launch](../../recordings/launch/lift-launch-v2-review.mp4), [T1](../../recordings/launch/t1-v2-review.mp4), [T2](../../recordings/launch/t2-v2-review.mp4), [T3](../../recordings/launch/t3-review.mp4), [T4](../../recordings/launch/t4-review.mp4) |
| Captions, audio-described transcripts, encoded hashes, loudness and source crop/hold receipts accompany the films. Three mixes meet −14±0.5 LUFS and ≤−1dBTP; 1,494 sampled OCR frames were checked. Human ear approval remains pending. | [Captions](../../recordings/launch/lift-launch-v2.vtt), [transcript](../../recordings/launch/lift-launch-v2-transcript.txt), [validation](../../recordings/launch/validation-v2.json), [source review](../../video/README.md#rebuild-v2), [v1 review](../../video/README.md#rebuild-v1) |
| The selected first-pass URL shot is 22.204855166s; it is distinct from the later 25.436s capture. The on-screen 19–26s context covers six successful previews of eight attempted public training URLs and excludes batch audio export. | [Selected source](../../video/README.md#rebuild-v2), [timing](../../video-v2/evidence/s11/training-timing.json) |
| Persona's task is open cart→reach checkout; four complete and low vision remains unknown. Guardrail is a separate SIMULATED local rehearsal with no statistical winner. Historical approval footage is disclosed. | [Source claims](../../video-v2/evidence/persona-summary.json), [crop receipts](../../video-v2/evidence/v2-crops.json) |
| V1 remains a fallback. The earlier 3:59 explainer is superseded; its selected-frame edits are not continuous live sessions. Full 1080p masters are retained outside Git; review copies are under 25MiB. | [V1](../../recordings/launch/lift-launch-A-review.mp4), [earlier explainer](../../recordings/s9/lift-explainer-review.mp4), [earlier delivery](../../recordings/s9/delivery.json), [rebuild](../../video/README.md#rebuild-v2) |

## Documentation checks

| Observation | Evidence |
| --- | --- |
| All retained Markdown files pass the local file/fragment check, including same-repository GitHub URLs. The checker also detects four deliberate broken-target controls. | [Link check](../../recordings/docs/link-check.json), [validation](../../recordings/docs/validation.json) |

### Detector tuning


`runtime/l3-config.json` was tuned by greedy coordinate hill-climbing (57 evaluations, one parameter at a time,
×0.8 / ×1.25 steps) on two SIMULATED training corpora (`npm run l3:traces -- --seed 4180|2001 --count 16`).
Hard constraints on every candidate: false-positive rate 0, flap count 0, no slower entry.
The result was then checked once on a separate held-out corpus generated from a seed the tuner never saw.

| Metric | Before | After (held-out) |
| --- | --- | --- |
| Score | 89.96 | **93.59** |
| Recall: overload | 0.939 | 0.949 |
| Recall: reading difficulty | 0.940 | 0.950 |
| Recall: motor difficulty | 0.922 | 0.937 |
| Recall: time pressure | 0.935 | 0.945 |
| Recall: lost / memory | 0.815 | **0.951** |
| Recall: form struggle | 0.846 | **0.884** |
| False-positive rate | 0 | 0 |
| Flap count | 0 | 0 |
| Time to enter | 2.66 s | 1.74 s |
| Time to exit (return to normal) | 14.4 s | 10.3 s |

Changed parameters: `weights.lost_memory.hesitation` 0.45→0.563, `weights.form_struggle.backspace` 0.7→0.875,
`weights.motor_difficulty.jitter` 0.8→1.0, `signals.jitterTurns` 18→14, `hysteresis.enterHoldMs` 1500→1200,
`hysteresis.exitThreshold` 0.38→0.475, `hysteresis.exitHoldMs` 8000→6400.

**Limits.** All traces are SIMULATED and come from the same generator, so the held-out check guards against
over-fitting to particular seeds, not against the generator's own assumptions about behaviour. These numbers are
tuning evidence, not evidence about real people.

The documentation set was reduced from 56 to 18 Markdown files after the narrated film merged (82 in the original audit). The same GitHub Markdown API renderer and local layout show the [baseline README](../../recordings/docs/readme-before.png), [problem-first README](../../recordings/docs/readme-after.png) and [rendered diagram](../../recordings/docs/readme-diagram.png). These are local renders, not screenshots of the GitHub branch page. [Full-still OCR and exact-value scan](../../recordings/docs/media-scan.json).

## Magnification and consented visitor experiments

[Magnification, Cloud recovery and real visitor events](low-vision-cloud-real.md) records the four-page recheck, the actual disposable Cloud write/compensation/deletion, and the prepared real-visitor experiment. Python remains unknown; public verification awaits deployment.
