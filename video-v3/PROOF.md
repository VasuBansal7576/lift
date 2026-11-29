# Lift launch v3 — narrated review

Recommended master: `/Users/vasu/Desktop/lift-ops/launch/lift-launch-v3.mp4`. 169.500 seconds; H.264 High, yuv420p, 1920×1080 at 30fps, AAC 320k, faststart. The v2 master and source are untouched. No deployment, hosting upload or submission was performed.

The script is 281 words at 149.6 recorded words per minute. Six chapter signposts, a one-line explanation per beat, and burned narration captions make the middle explicit. The cold-open speech keeps its original source and clock. Whole-mix normalization and AAC encoding apply.

## Narrator

[All six auditions and scores](evidence/voice-auditions.md). Kokoro af_heart has the highest predicted naturalness among auditions with raw Whisper WER ≤5%. Same passage and speed for all six. UTMOS22 strong is a model estimate, not a human listening score. Gentle EQ/compression, a deterministic −62 dBFS room floor and 10dB music ducking are included. No fabricated breaths.

| Voice | Predicted MOS | Raw WER |
| --- | ---: | ---: |
| af_heart | 4.5357 | 2.70% |
| af_bella | 4.4204 | 2.70% |
| am_michael | 4.4357 | 0.00% |
| am_fenrir | 4.4840 | 0.00% |
| bf_emma | 4.4315 | 0.00% |
| bm_george | 4.3718 | 2.70% |

## Two full review passes

Pass 1: `launch/v3/pass1.mp4`. Every 1fps frame and scene neighbour was inspected. Found and fixed a brief Make room/One step title collision, native scorecard intro touching the top explanation, and source footnotes touching native/CLI frames. Added a dark chapter chip for contrast over the original cold-open UI; moved the evolution schematic above the draft cards. All 14 sheets were actually inspected.

Pass 2: `launch/lift-launch-v3.mp4`. Every 1fps frame and scene neighbour was inspected. All 14 final sheets inspected. The chapter chip is readable over the cold open; the calm titles no longer collide; the native scorecard intro clears the explanation; native/CLI footage clears the source notes; the schematic clears moving draft cards. Exact entered approval glyphs, unknown low vision, wide intervals, SIMULATED tags, and end-card credits remain. The native scorecard is still the densest shot, but no blocking visual finding remains. Sound measured, not heard.

| Check | First pass | Final pass |
| --- | --- | --- |
| Hook within five seconds | yes: original focus run and real-tree synthesis | yes |
| Problem explained | editorial yes; no audience study | yes: missing names, common barriers, preview |
| Flagsmith is the engine | yes: assignment and reversible routing explained | yes |
| One focal point / readable frame | fix: title, intro and footnote spacing; chapter contrast | yes; scorecard remains the densest shot |
| Text holds / motion | yes: original moves, explicit narration holds | yes; no craft warnings |
| Music arc | constructed, not heard | sparse opening, continuous bed, resolved ending; ear review pending |
| Loudness / clipping | measured in pass1 log | -14.18 LUFS; -1.23 dBTP |
| Dead air | no unintended silent stretch | continuous bed; deliberate cold open |
| Numbers sourced | claims.json and preserved footage | yes, source and new timeline below |
| SIMULATED | visible in every applicable beat | yes; spoken in Persona, rehearsal and Cloud sections |
| Secrets / PII | source already scanned in v2; new source reviewed | 407 master + 407 review OCR frames; strings and exact private values pass |
| Captions / ASR | independent source-word timings and script spelling | final-mix ASR matches after disclosed orthographic normalization |
| Flash screen | measured pass in QA receipt | max 1 large mean-luminance transitions/s; engineering screen |

## Delivery measurements

Master SHA256: `e31b624b989f4659daf1ff753cc3d8f7bad11d48e5d2c93b7e153fcda820a1b8`. Review SHA256: `45f9afa44b3295d089cec443760841a9b05a66278cad60d09e3a02c357a7f2bb`. Scan, flash, loudness and ASR receipts are bound to the actual encode hashes. Master 15.73 MiB; review 10.83 MiB.

Final-mix raw WER: 1.42%. Orthographic-normalized WER: 0.00%. The only allowed mappings are Lift/Lyft homophone spelling and ten/10, sixteen/16, eight hundred/800. Raw references and hypotheses remain in `evidence/asr-final.json`. No script prompt was supplied to Whisper. Burned captions use verified script spelling and independently transcribed word times.

Full observed receipts: [validation](evidence/validation-v3.json), [source gate](evidence/check-final.json), [caption verification](evidence/source-validation.json), [retiming](evidence/retiming.json). Caption max is seven words; all one-line explanations are nine words or fewer. Authored palette contrast is at least 6.47:1; captured UI is outside that calculation.

## Claim boundaries

Persona: four of five simulated constrained agents reach checkout; low vision remains unknown in this recorded run. This is not disabled-user research, a purchase, or human conversion data. The native report wording is retained and the actual task is stated.

Guardrail: a separate simulated self-hosted rehearsal, one independent task attempt per need/variant, wide posterior intervals, no statistical winner. The approval excerpt is the earlier workflow and a harness stands in for the owner. Native override and same-identity routing prove configuration separately.

Cloud: 800 simulated identities; >99% is a model belief, with a wide relative-lift interval. The 16-site result counts newly introduced violations, not all errors. The selected public-page scan and successful-preview training percentiles keep their original qualifiers. No compliance claim.

## Film-time map

Every factual on-screen number retains its v2 source in [claims.json](evidence/claims.json). The frozen input snapshot records the original scene HTML and baseline commit. Native media hashes are in [asset identities](evidence/asset-identities.json). Chapter numbers are editorial ordinals.

| Film time | Beat | What to look for |
| --- | --- | --- |
| 00:00.000 | hook | Unnamed controls leave you guessing. |
| 00:05.000 | meaning | Original opening / end lockup. |
| 00:10.000 | people | Access starts with everyday tasks. |
| 00:14.142 | web | Automated checks reveal common barriers. |
| 00:19.265 | six | Start with the barriers you can identify. |
| 00:24.644 | reveal | Preview a repair before you approve. |
| 00:29.533 | url | Scan the page. Review the proposed fixes. |
| 00:39.533 | gate | Reject unsafe changes before traffic. |
| 00:43.270 | repair | Hear the same links, before and after. |
| 00:49.270 | owner | You choose what to keep or undo. |
| 00:55.887 | drafts | Only passing drafts can enter an experiment. |
| 01:04.210 | approve | Approval authorizes a specific rollout. |
| 01:10.464 | calm | Reduce pressure around the current task. |
| 01:16.964 | privacy | Share a session state, with visible controls. |
| 01:23.133 | persona | Simulated attempts reveal what remains unknown. |
| 01:32.139 | engine | Flagsmith chooses which experience each visitor receives. |
| 01:39.118 | guard-hook | An average can hide a blocked task. |
| 01:43.239 | guard-score | Small samples support caution, not a winner. |
| 01:50.389 | guard-approval | The earlier approval workflow checks the exact proposal. |
| 01:55.389 | guard-native | A native override routes the safer fallback. |
| 01:58.389 | guard-route | One identity gets a working keyboard path. |
| 02:05.389 | cloud | Model confidence describes simulated traffic here. |
| 02:16.889 | rollout | The recorded allocation follows the simulated result. |
| 02:20.889 | skill | The skill runs a repeatable Flagsmith job. |
| 02:26.889 | judges | One training page improves; review still matters. |
| 02:32.889 | unseen | Count new violations, not total accessibility. |
| 02:40.124 | honest | The next test is with real people. |
| 02:44.458 | end | Original opening / end lockup. |

## Limits and deferred work

A human listening approval and a first-time audience study are not claimed. The automatic naturalness/ASR scores and visual review are the evidence available here. The Guardrail table is the densest shot; a separate slower walkthrough would help phone viewers. T1/T2 narrated cuts were deferred at the captain’s direction to finish the master QA before 19:45. V2 remains available as fallback.

Music: “Digital Lemonade” by Kevin MacLeod, CC BY4.0, edited; the end card and [credits](CREDITS.md) retain attribution. Source, narration, model and font licences are recorded there. Render timings are in [render timing](evidence/render-timing.json).
