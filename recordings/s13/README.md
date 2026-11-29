# S13 — Lift Guardrail proof

All Panel measurements and experiment resources are **SIMULATED**. No real customer conversions or compliance claim. **approval typed by recording harness, standing in for the site owner**. The harness typed into a real PTY through the normal CLI gate; it did not bypass the prompt. The wrong-id refusal and correct approval are in the same uninterrupted recording.

| Claim | File | Timestamp / what to inspect |
| --- | --- | --- |
| Measured keyboard/screen-reader regression; both rendered variants pass axe | [scorecard.json](scorecard.json), [final-scorecard.png](final-scorecard.png), [blind-A.webm](blind-A.webm), [blind-B.webm](blind-B.webm), [keyboard-A.webm](keyboard-A.webm), [keyboard-B.webm](keyboard-B.webm) | Panel results are independently assessed; B exploration is `unreachable` (blind: 1 state, keyboard: 2 states, zero unexplored). A reaches Order confirmed. Raw paired traces are included. |
| Per-need scorecard and safe fallback proposal | [final-proposals.png](final-proposals.png), [native-routing.mp4](native-routing.mp4) | Opening scorecard/proposal scenes; wide intervals and Not enough data remain visible. Motor intervals are Wilson 95% over 20 unique seeds; Bayesian intervals are separate. |
| Same TTY gate refuses, then applies the exact hash-bound action | [guardrail-flow.mp4](guardrail-flow.mp4), [wrong-id-refused.png](wrong-id-refused.png), [approval-applied.png](approval-applied.png), [approval-terminal.txt](approval-terminal.txt) | 00:11.5 wrong phrase refused; 00:20.5 approved apply succeeds. This historical workflow recording uses the earlier attempt-based scorecard; the final calibrated measurements are the files above. |
| Segment override exists in the real self-hosted Flagsmith UI | [final-native-override.png](final-native-override.png), [native-routing.mp4](native-routing.mp4), [keyboard-apply-audit.jsonl](keyboard-apply-audit.jsonl) | Native Segment Overrides panel: dedicated keyboard override first, Control A 100%, B 0%; experiment-managed override is preserved below it. Fresh Playwright Chromium; separate login context was closed before video recording. |
| Same actual Flagsmith identity gets B without preference and A with keyboard need, then completes by Tab/Enter | [native-B-keyboard-blocked.png](native-B-keyboard-blocked.png), [native-keyboard-A-confirmed.png](native-keyboard-A-confirmed.png), [native-evaluation.json](native-evaluation.json), [native-routing.mp4](native-routing.mp4) | Final scenes. `simulated-1` is selected from the actual readback (all 10 identities retained in [identity-readback.json](identity-readback.json)). No query parameter forces a variant; the app evaluates the fresh Flagsmith document with transient traits. |
| Partial failure is recoverable and visible | [verified-repair-audit.jsonl](verified-repair-audit.jsonl); committed step-3 and concurrent-edit tests | First prototype wrote a note and empty segment69, then native priority validation rejected the override. That failed clip remains private at `/Users/vasu/Desktop/lift-ops/proofs/s13/first-attempt-partial-failure.mp4`. Fresh approved repair removed69 and re-read the prior effective state. Final code automatically compensates provably owned changes, or prints exact state now / conditional manual undo. |
| Native experiment allocation API works with approval | [native-allocation-audit.jsonl](native-allocation-audit.jsonl) | Explicit local rehearsal moved experiment11 B from0 to50 points through the native rollout API, preserving audience/enrolment/priorities. This is not a Thompson-selected winner. |
| Cloud read-only compatibility | [cloud-readonly.json](cloud-readonly.json) | Dated Admin GET smoke: 60 flags,53 multivariate,24 experiments plus a feature snapshot. Cloud writes were not attempted. |

## Final measured scorecard

| Need | A | B | Winner decision |
| --- | --- | --- | --- |
| blind | 1/1 | 0/1 | not_enough_data |
| keyboard | 1/1 | 0/1 | not_enough_data |
| tremor | 20/20 | 20/20 | not_enough_data |
| low-vision | 0/0; 1 unknown | 0/0; 1 unknown | not_enough_data |
| cognitive | 1/1 | 1/1 | not_enough_data |

Low vision exhausted its bounded search on both variants: **unknown**, excluded from breaches and winner decisions. Cognitive succeeds on both. Motor's 20/20 on each is seeded simulated pointer sampling, not 20 people. Repeated deterministic runs do not inflate n; overlapping motor samples are deduplicated by sampleId. Overall posteriors average needs equally rather than allowing motor rollouts to dominate. No statistical winner is claimed with these data. The evidence uses the calibrated bounded explorer with its deterministic heuristic ranker; live LLM ranking is supported by the Panel but is not claimed by this demo.

## Scope and replay

Dedicated self-hosted resources: feature `checkout_redesign_s13` id62, draft/created experiment11, metric9, keyboard segment70, experiment-managed segment68. B is now50% in the **SIMULATED local rehearsal** and keyboard override serves A. No real events were sent, no other stream's flags were changed, and the shared compose stack was never stopped. Browsers and this stream's local server are closed after proof work.

Default scans are read-only. Writes require exact typed approval and a fresh matching snapshot, including native experiment control/audience context. Explicit candidates require passing axe evidence before increased traffic. The native experiment's control value/enabled state and weights can differ from the environment default. Server/local-rendered sites need a custom adapter; built-in forcing supports browser Flagsmith evaluation calls. Persisted identity GET traits are intentionally unsupported; transient identity POSTs are locally evaluated without persistence. Read-only/replay restrictions can make some tasks untestable; search budgets and infrastructure failures are not accessibility breaches.

Runtime dependency: S12 calibrated `runPanel`, initially tested via `--panel-module` at its separate checkout (safe head5731481); only its contract commits are carried in this branch. Merge the Persona Panel runtime before using the default relative import.

```sh
# Start the local checkout in one terminal (existing dedicated resources).
npm run guardrail:demo -- --port 4360
# In another terminal; heuristic-config.json contains {"provider":"heuristic"}.
npm run guardrail -- --selfhost --project 1 --flag checkout_redesign_s13 --experiment 11 --url http://127.0.0.1:4360 --task 'Complete checkout' --success-text 'Order confirmed' --allow-local-mutations --panel-config /path/to/heuristic-config.json --panel-module /path/to/panel/index.ts --out /tmp/s13-check --dashboard
npm run --silent eval:guardrail -- --config guardrail/config.json --targets guardrail/eval-targets.json
```

Tunables: `guardrail/config.json` thresholds/delta/sample minima/posterior confidence/credible mass/draws/step bound/seed/trials. Planner and exploration tunables stay in the Panel config. Eval calibrates supplied counts, not browser or human conversion outcomes.

## Validation and integrity

Focused Guardrail/dashboard/approval checks and typecheck are recorded in [validation.json](validation.json); pure stats eval is in [eval.json](eval.json). Screenshot/video secret scan samples2fps plus all published stills, with2 OCR workers, and checks known secret values. `secret-scan.json` and `manifest.json` record the results. Clips are continuous originals or full re-encodes with no cuts, fake text, overlaid outcomes or hidden failures. The separate terminal viewer shows the literal live PTY output with the required stand-in disclosure.
