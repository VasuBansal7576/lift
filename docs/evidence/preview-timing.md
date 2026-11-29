# URL-to-gated-preview timing

Final measurement: 29 November 2026, sequential Chromium, `nice -n 15`, one global heavy slot. **Eight public training URLs attempted; six completed and passed, two failed.** Successful-preview percentiles exclude failures, which remain in the table. This is one run per engine on a shared Mac, not a controlled multi-repeat benchmark or an arbitrary-site guarantee.

**Baseline median 21.47s / p90 23.60s → final median 19.00s / p90 26.06s.** Median improved by about 11.5%; p90 regressed. Do not claim a dramatic end-to-end speed-up or 100× new-site acceleration. The final configuration restores the original 1200ms navigation settle and withholds asynchronous focus/semantic changes. Template reuse and learning are off by default, and were off in this comparison.

| Public training URL            | Pinned baseline seconds | Final seconds | Final result                              |
| ------------------------------ | ----------------------: | ------------: | ----------------------------------------- |
| https://example.com/           |                   18.14 |         13.53 | Passed; 0 repairs; eight full axe passes  |
| https://info.cern.ch/          |                    0.83 |          1.08 | Failed: fetch/HTML                        |
| https://www.python.org/        |                   23.35 |         26.06 | Passed; 8 repairs; eight full axe passes  |
| https://www.rust-lang.org/     |                   20.68 |         15.28 | Passed; 0 repairs; eight full axe passes  |
| https://www.djangoproject.com/ |                   23.60 |         17.68 | Passed; 49 repairs; eight full axe passes |
| https://www.mozilla.org/en-US/ |                   22.25 |         21.80 | Passed; 0 repairs; eight full axe passes  |
| https://www.gnu.org/           |                   27.24 |         10.79 | Failed: fetch/HTML                        |
| https://www.kernel.org/        |                   20.13 |         20.32 | Passed; 7 repairs; eight full axe passes  |

## Where the time goes

Median milliseconds per completed URL in the **final six-page run**. These are wall-time spans, not Worker CPU measurements.

| Stage                    | Median ms | What it covers                                                                              |
| ------------------------ | --------: | ------------------------------------------------------------------------------------------- |
| Navigation / settle      |      4586 | Three real navigations, including the original 1200ms settle each                           |
| Complete axe passes      |      7064 | Eight full passes; no resources removed from the gate                                       |
| Tree / Tab probes        |      2341 | Both sides; the same 24-press budget, real CDP announcements and delayed-change observation |
| Image captioning         |         0 | No eligible provider work / zero model calls                                                |
| Other model calls        |         0 | Zero in this sample                                                                         |
| Report                   |       2.5 | Local HTML report construction/write                                                        |
| DOM and hover heuristics |       563 | Evidence projection after stability, plus bounded hover checks                              |

Other time includes robots/DNS policy, screenshots, fresh control comparison, guarded application and artifact writes. Per-stage medians do not add to the overall median; `gate_rescan` is an inclusive parent of axe/DOM work and is deliberately not added again. Zero captioning here does not establish an LLM/vision speed-up. Audio synthesis is not part of this batch benchmark; it is included in the separate instant request clock.

The first findings stream before spec generation and the final gate. **Final Flagsmith example:** 32 automated node/rule findings streamed at **5.67s**; the full gated report with two speech exports was ready at **25.11s** on the server request clock (**25.44s** from UI submission to the rendered report link). That is a single real-site example, not a median or a compliance claim.

The video and machine timeline record both clocks separately. Warm **already-gated native HTML delivery** measured about **20ms median / 37ms p90** on the owned local sample; that is author-once/deliver-many, not a new-site gate ([scope and raw proof](native-delivery.md)).

## What changed

- Reuse a serial browser/context while clearing cookies and storage from prior target/frame/redirect origins between independent audits. Close each audit page and remove its policy route.
- Omit recorder-only captions/waits and video encoding when no recording is requested.
- Collect DOM evidence after stable axe findings, rather than repeating the expensive projection on each stability pass.
- Tab presentation waits are 32ms. The original 160ms observation windows overlap, with a final tail; delayed focus/name/removal/visibility changes conservatively withhold a pass. Referenced labels are observed too. The bounded probe remains a simulation, not a complete journey test.
- Candidate keyboard checks can inspect the affected node; complete final page checks remain mandatory. Stability sample counts, visual limits, runtime atomic validation, request policy and regression checks remain.
- Contrast search uses binary search but returns the exact first integer mixing step of the original exhaustive search; a reference comparison verifies it.

Navigation already used `domcontentloaded`. Heavy resources/fonts were not blocked, so the controls and gate still see the real page. There are no per-host repair rules. Initial experiments reduced settle to 500ms; that was restored before the final measurement to preserve observation time. The initial 10.19s median / 12.34s p90 is historical development evidence, **not the current performance claim**.

Higher shared-machine CPU contention also makes attribution uncertain; all final URL starts/ends stayed below the mandatory load limit of 8.

## Reproduce

```sh
python3 scripts/s11/heavy.py npm run --silent eval:s11 -- --baseline --targets scripts/s11/training.txt --out artifacts/s11-baseline
python3 scripts/s11/heavy.py npm run --silent eval:s11 -- --config scripts/s11/speed.json --targets scripts/s11/training.txt --out artifacts/s11-final
```

`--baseline` extracts pinned `8c55338` into a private temporary directory, instruments it using the locked installed dependencies, and deletes it afterward. It does not switch the checkout. The original engine records its original audit video/captions; the new unrecorded preview omits that optional work. Batch process/browser startup is outside per-URL time.

The instant UI instead measures from receipt of the local request through browser allocation, gate, audio and report creation.

Tunables remain in `fixer/config.json`: navigation/settle/Tab budgets, existing safety thresholds, model/provider budgets and optional structural-library settings. `eval:s11` emits one JSON score with failure/blocked-gate/time penalties. Template matches never transfer approval. [Frozen reuse evaluation](template-reuse.md): 1/7 eligible hits, no demonstrated latency gain; library defaults off.

Raw data: [baseline](s11-speed-baseline.json), [final](s11-speed-final.json), [initial development run](s11-speed-initial.json). The original initial-summary median used lower nearest rank; the documented baseline and final use the conventional median, and nearest-rank p90.
