# Lift launch v2 — evidence and review ledger

Recommended master: `/Users/vasu/Desktop/lift-ops/launch/lift-launch-v2.mp4`, **179.000s**. T1 v2:61.5s; T2 v2:65s. T3/T4 retain verified v1 cuts. V1 source, masters, captions and review files remain unchanged; preservation hashes pass. Nothing deployed, uploaded or submitted.

## Proposed YouTube titles

1. **Lift: A/B tests that cannot average away a need (Flagsmith)**
2. **Lift: From unnamed checkout fields to a tested preview**
3. **Lift Guardrail: Keep the experiment, protect the customer**

## Two full v2 review passes

Pass1: `checkpoints/v2-pass1.mp4`. All nine 1 fps sheets, six scene-neighbour sheets and both 150-frame statistic sheets inspected. The parent accepted the 24 s Guardrail, with one finding: breach rows were too small. The fix keeps 1 s native context, then magnifies exact native banner/column pixels with red B-row outlines. Wide intervals and Not enough data remain. No UI outcome text was replaced.

Final pass: `lift-launch-v2.mp4`. All nine 1 fps sheets, six scene-neighbour sheets(120 samples), both 150-frame statistic sheets and all twelve T1/T2 contact/edit sheets inspected. Critical UI also inspected at full resolution. Corrected detail: `checkpoints/v2-scorecard-fixed-5s.mp4`. No remaining picture findings. Human listening approval is not claimed.

| Criterion | Pass1 | Final pass |
| --- | --- | --- |
| Hook within 5 s | yes | yes: actual checkout focus, exact role wall |
| Problem by 30 s | editorial yes | yes; no audience study claimed |
| Flagsmith is the engine | yes | yes: assignment, events, rollout, remote Undo, native per-need override |
| One focal point | yes | yes: UI detail and response-led pushes |
| No dense/unreadable frame | fix | yes: native scorecard columns enlarged |
| Readable holds | except scorecard | yes: authored citations 50 px, native detail enlarged, qualifiers persist |
| No raw slideshow | yes | yes: focus, type, gate collision, cards, wipes, actual responses |
| Intentional beat motion | yes | yes: 120 BPM grid, expo reveals/pushes |
| Music arc | constructed | sparse problem, lift, drive, outro; ear review pending |
| Loudness/no clipping | measured pass | three mixes meet −14±0.5LUFS and≤−1dBTP |
| No dead air | signal pass | continuous bed except deliberate opening breath |
| Every number sourced | yes | claims.json and scene ledger below |
| SIMULATED visible | yes | Panel, separate rehearsal, live shop and experiment tags |
| No detected secrets/PII | source scans | six final encode scans, 2 fps+edits, strings, exact private values |
| Captions accurate | source timings |speech content matches Whisper; 3 VTT timing checks |
| Flash screen | pass | engineering screen ≤ 3 large transitions/s, not clinical certification |

## Claim boundaries

The hook is framed as the **risk of optimizing only the average**. The calibrated Guardrail has one independent screen-reader attempt and one keyboard attempt per variant, with wide posterior intervals. No statistical winner. Typed approval is an earlier workflow, labelled on screen. Final native override and same-identity SDK readback prove routing separately. Both variants pass axe; B deliberately uses a pointer-only button, so task probes reveal what the static gate misses. This is a separate self-hosted SIMULATED rehearsal, not the Cloud 800-identity experiment.

Exact Panel report: “5 of your customers tried to buy;0 could not;1 not yet measurable.” Actual task: **open cart and reach checkout**, not purchase. Four complete; low vision exhausts search budget and stays unknown. Simulated constrained agents, not disabled-user research. No staged shop failure.

S11 selected UI timing:22.204855166s, recorder1.065312792→23.270167958, archived `video-v2/evidence/s11/README.md` **line44** and its timeline JSON. On screen: “22.2s · this run ·19–26s typical across8sites(median–p90)”, plus training set,6/8passed and successful-preview percentiles. Batch median19.00s/p9026.06s covers6successes among8attempted training URLs, excluding audio export; selected UI run includes audio. No comparative speed claim. A later25.436s capture is distinct and is not paired with this ticker.

Cloud:800SIMULATED identities, >99%model belief, wide relative-lift interval+42.4%→+102.2%; no real conversion claim. “24→0” means newly introduced violations on16private unseen sites, not all errors. L3 score89.96→93.59 uses held-out SIMULATED traces from the same generator. S8 measured40.5min;425min manual baseline and384.5min saving are estimates.

## Encoded delivery measurements

| File | Duration | MiB | OCR samples | SHA256 |
| --- | --- | --- | --- | --- |
| lift-launch-v2.mp4 | 179s | 17.00 | 438 | `f9d6d13f2f80247f36f2703936b3462229074f03c0fa8b07d3dec7320e4d9db7` |
| lift-launch-v2-review.mp4 | 179s | 11.47 | 438 | `cdbb4f6560602106adabc491fb5c8c1fa898370f1428f223c8d5970a039ae056` |
| t1-v2.mp4 | 61.5s | 6.50 | 151 | `900fff7f43980349127f1b5ebce3b3f8346ac1ea43d9b753957df7975ea225e2` |
| t1-v2-review.mp4 | 61.5s | 4.21 | 151 | `e6db156311aef34316a53962f683ec7724d700b52f3bea96b482eafde6a3ef86` |
| t2-v2.mp4 | 65s | 6.52 | 158 | `45034db85242219db522d92375103fc546bd4312f7f5ecd637ce06e567309313` |
| t2-v2-review.mp4 | 65s | 4.44 | 158 | `707c20702d2b14ad55c6fcc738f2162b4f2d93f5fd1874137233e53618df6bef` |

| Mix | LUFS integrated | True peak dBTP |
| --- | --- | --- |
| lift-launch-v2 | -14.00 | -1.13 |
| t1-v2 | -13.94 | -1.27 |
| t2-v2 | -13.95 | -1.04 |

Total final sampled OCR frames: **1494**. H.264 High,yuv420p,1920×1080,30fps,AAC,faststart. Size limits pass. One OCR process at a time; SHA256 binds scans to actual encodes. Seventeen exact configured private values checked without logging them. Raw-string exceptions, if present, are only individually reviewed exact hashes of six-byte compressed-media coincidences; no OCR or exact-private exceptions.

Engineering flash screen: maximum **1** large transition/s. Ten authored palette pairs, minimum5.836:1; captured UI is outside that assessment. Both150-frame WebAIM checks pass: values reveal once and hold. Whisper emits17tokens; the sole normalization is checkbox→check box, yielding18ordered words. Three source/layout gates have zero errors; dense-timeline, intentional overlap/reveal and independent-media warnings reviewed. Receipts: validation-v2.json; evidence/source-gates.json, final-visual-review.json, asr-diegetic.json and caption-validation.json.

## Master sources

| Film time | Scene | Source / scope |
| --- | --- | --- |
| 0:00–0:05 | hook | Real checkout focus run, enlarged so each unnamed control fills the frame. Four textbox role words and a checkbox word build over it. Accessible-name readout is empty. Exact role speech is synthesized, not VoiceOver. |
| 0:05–0:10 | meaning | Why the missing accessible names matter. |
| 0:10–0:14 | people | video-v2/evidence/claims.json · WHO |
| 0:14–0:19 | web | video-v2/evidence/claims.json · ©WebAIM Million2026 |
| 0:19–0:23 | six | video-v2/evidence/claims.json · ©WebAIM Million2026 |
| 0:23–0:26 | dilemma | Owner dilemma: time and development capacity. |
| 0:26–0:30 | overlays | video-v2/evidence/claims.json · FTC/EAA/ADA/RPwD |
| 0:30–0:35 | reveal | Lift. Accessibility that proves itself. Zero code. |
| 0:35–0:45 | url | video-v2/evidence/s11/README.md line44 + www.flagsmith.com-timeline.json;1.065312792→23.270167958 =22.204855166s. Selected first-pass run; elapsed ticker; playback sped up. On-screen context19–26s median–p90;6/8training previews passed. See evidence/s11/training-timing.json. |
| 0:45–0:50 | live | video-v2/evidence/live-demo.json: own fresh public demo capture, Cloud200/events202,10repairs. No purchase. |
| 0:50–0:57 | persona | video-v2/evidence/persona-summary.json; owner-gemma-final/summary.json, owner-report.png and five panel-before webms. Exact native headline:5 tried;0 could not;1 not yet measurable. SIMULATED; actual task=open cart→reach checkout. Four complete, low-vision search-budget unknown. No purchase or real-user research. |
| 0:57–1:00 | gate | Diagram shows code-backed gate and edge fail-open sequence. |
| 1:00–1:06 | repair | video-v2/evidence/s11/*listen.txt and speech excerpts. SQLite public training; URL-inferred fiddle, owner review required. |
| 1:06–1:11 | owner | docs/evidence/s2/source-demo.patch + actual owner recording. Attribute excerpt is reflowed; no external source PR. |
| 1:11–1:16 | drafts | recordings/s3/gemini-gate.png ·10drafts,1pass,9rejections |
| 1:16–1:22 | approve | video-v2/evidence/approve-glyphs.json · actual APPROVE1739 typed by harness |
| 1:22–1:28.5 | calm | video-v2/evidence/timer-real.json + l3-montage.json; SIMULATED inputs, genuine response. Timer hold85s. Ambiguous motor excerpt cut. |
| 1:28.5–1:33.5 | privacy | Only session state shared; real consent banner. |
| 1:33.5–1:38.5 | engine | Visitor → Edge → Flagsmith → runtime → visitor, reversible. |
| 1:38.5–1:42.5 | guard-hook | Risk framing for aggregate-only optimization, followed by a separate SIMULATED rehearsal; not a universal factual claim about every A/B experiment. |
| 1:42.5–1:47.5 | guard-score | recordings/s13/final-scorecard.png:1s native context, then magnified native banner and four relevant rows/columns. Screen reader and keyboard:B0/1 versus A1/1; B95%CI1.4–83.8%, A15.6–98.8%. All say Not enough data. Red editorial B-row outlines. Safety fallback, no statistical winner. |
| 1:47.5–1:52.5 | guard-approval | recordings/s13/guardrail-flow.mp4:11.25–13.25s wrong-id/no writes;17.9–20s exact APPROVE4f1020ebb09aefb26117; final hold0.9s. Historical workflow used earlier scorecard, disclosed. Recording harness stands in for owner. |
| 1:52.5–1:55.5 | guard-native | recordings/s13/final-native-override.png: native Segment Overrides, keyboard segment70, Control A100%, B0%; original experiment retained. Actual readback/native-evaluation.json. No reconstructed UI. |
| 1:55.5–2:02.5 | guard-route | recordings/s13/native-routing.mp4:12.2–15.6s, identity simulated-1; no-need→B, keyboard→A, actual Tab/Enter→Order confirmed. Fresh local SDK document, no forced query. B hold1s, final2.6s. Pointer-only B is deliberate SIMULATED fixture. No purchase. |
| 2:02.5–2:06.5 | delete | Flagsmith provides assignment, event measurement, rollout allocation and remote control; local visitor Undo is independent. |
| 2:06.5–2:18 | cloud | recordings/s3/inference-audit.json, audit[0];800SIMULATED identities, model belief>99%, relative-lift interval+42.4%→+102.2%; wide interval. |
| 2:18–2:22 | rollout | recordings/s3/cloud-allocation.png · actual100%winning allocation, simulated outcomes |
| 2:22–2:28 | skill | recordings/t3-t4/t4-skill-run.mp4 · actual official CLI approval harness |
| 2:28–2:34 | judges | video-v2/evidence/s11/README.md ·32→6axe node/rule findings on flagsmith.com; name URL-inferred, owner reviews before rollout |
| 2:34–2:40 | unseen | README.md private evaluation aggregate:16unseen sites,24→0newly introduced violations; not all errors |
| 2:40–2:45 | l3score | docs/evidence/hillclimb-l3.md ·89.96→93.59, held-out SIMULATED traces, same generator |
| 2:45–2:50 | time | recordings/s8/timeline-source.json ·40.5min actual wall,425min manual estimate,384.5min estimated saving |
| 2:50–2:54 | honest | Confident limitation card and next human validation step. |
| 2:54–2:59 | end | Five-second CTA: Try it live→vasubansal7576.github.io/lift/demo; Built on Flagsmith; CC BY music credit. |

## T1 v2

| Film time | Scene | Source / scope |
| --- | --- | --- |
| 0:00–0:05 | hook | Real checkout focus run, enlarged so each unnamed control fills the frame. Four textbox role words and a checkbox word build over it. Accessible-name readout is empty. Exact role speech is synthesized, not VoiceOver. |
| 0:05–0:10 | t1-title | Did the repair help? T1 · Real experiment, real events, honest uncertainty. |
| 0:10–0:13 | gate | Diagram shows code-backed gate and edge fail-open sequence. |
| 0:13–0:24.5 | cloud | recordings/s3/inference-audit.json, audit[0];800SIMULATED identities, model belief>99%, relative-lift interval+42.4%→+102.2%; wide interval. |
| 0:24.5–0:28.5 | guard-hook | Risk framing for aggregate-only optimization, followed by a separate SIMULATED rehearsal; not a universal factual claim about every A/B experiment. |
| 0:28.5–0:33.5 | guard-score | recordings/s13/final-scorecard.png:1s native context, then magnified native banner and four relevant rows/columns. Screen reader and keyboard:B0/1 versus A1/1; B95%CI1.4–83.8%, A15.6–98.8%. All say Not enough data. Red editorial B-row outlines. Safety fallback, no statistical winner. |
| 0:33.5–0:38.5 | guard-approval | recordings/s13/guardrail-flow.mp4:11.25–13.25s wrong-id/no writes;17.9–20s exact APPROVE4f1020ebb09aefb26117; final hold0.9s. Historical workflow used earlier scorecard, disclosed. Recording harness stands in for owner. |
| 0:38.5–0:41.5 | guard-native | recordings/s13/final-native-override.png: native Segment Overrides, keyboard segment70, Control A100%, B0%; original experiment retained. Actual readback/native-evaluation.json. No reconstructed UI. |
| 0:41.5–0:48.5 | guard-route | recordings/s13/native-routing.mp4:12.2–15.6s, identity simulated-1; no-need→B, keyboard→A, actual Tab/Enter→Order confirmed. Fresh local SDK document, no forced query. B hold1s, final2.6s. Pointer-only B is deliberate SIMULATED fixture. No purchase. |
| 0:48.5–0:52.5 | rollout | recordings/s3/cloud-allocation.png · actual100%winning allocation, simulated outcomes |
| 0:52.5–0:56.5 | honest | Confident limitation card and next human validation step. |
| 0:56.5–1:01.5 | end | Five-second CTA: Try it live→vasubansal7576.github.io/lift/demo; Built on Flagsmith; CC BY music credit. |

## T2 v2

| Film time | Scene | Source / scope |
| --- | --- | --- |
| 0:00–0:05 | hook | Real checkout focus run, enlarged so each unnamed control fills the frame. Four textbox role words and a checkbox word build over it. Accessible-name readout is empty. Exact role speech is synthesized, not VoiceOver. |
| 0:05–0:10 | t2-title | Let the agent do the legwork. T2 · AI proposes. A human approves. |
| 0:10–0:20 | url | video-v2/evidence/s11/README.md line44 + www.flagsmith.com-timeline.json;1.065312792→23.270167958 =22.204855166s. Selected first-pass run; elapsed ticker; playback sped up. On-screen context19–26s median–p90;6/8training previews passed. See evidence/s11/training-timing.json. |
| 0:20–0:25 | live | video-v2/evidence/live-demo.json: own fresh public demo capture, Cloud200/events202,10repairs. No purchase. |
| 0:25–0:32 | persona | video-v2/evidence/persona-summary.json; owner-gemma-final/summary.json, owner-report.png and five panel-before webms. Exact native headline:5 tried;0 could not;1 not yet measurable. SIMULATED; actual task=open cart→reach checkout. Four complete, low-vision search-budget unknown. No purchase or real-user research. |
| 0:32–0:36 | guard-hook | Risk framing for aggregate-only optimization, followed by a separate SIMULATED rehearsal; not a universal factual claim about every A/B experiment. |
| 0:36–0:41 | guard-score | recordings/s13/final-scorecard.png:1s native context, then magnified native banner and four relevant rows/columns. Screen reader and keyboard:B0/1 versus A1/1; B95%CI1.4–83.8%, A15.6–98.8%. All say Not enough data. Red editorial B-row outlines. Safety fallback, no statistical winner. |
| 0:41–0:46 | guard-approval | recordings/s13/guardrail-flow.mp4:11.25–13.25s wrong-id/no writes;17.9–20s exact APPROVE4f1020ebb09aefb26117; final hold0.9s. Historical workflow used earlier scorecard, disclosed. Recording harness stands in for owner. |
| 0:46–0:49 | guard-native | recordings/s13/final-native-override.png: native Segment Overrides, keyboard segment70, Control A100%, B0%; original experiment retained. Actual readback/native-evaluation.json. No reconstructed UI. |
| 0:49–0:56 | guard-route | recordings/s13/native-routing.mp4:12.2–15.6s, identity simulated-1; no-need→B, keyboard→A, actual Tab/Enter→Order confirmed. Fresh local SDK document, no forced query. B hold1s, final2.6s. Pointer-only B is deliberate SIMULATED fixture. No purchase. |
| 0:56–1:00 | honest | Confident limitation card and next human validation step. |
| 1:00–1:05 | end | Five-second CTA: Try it live→vasubansal7576.github.io/lift/demo; Built on Flagsmith; CC BY music credit. |

## Rebuild, licences and limits

Editable source: video-v2/README.md. Exact crops, excerpts and holds:prepare-v2.py and evidence/v2-crops.json. Pinned HyperFrames0.9.106, local only. Heavy jobs take one slot, wait load≤8, nice15, one browser worker and four encoder threads. Final preset medium. Render timing:evidence/render-timing.json.

Mix A has no narrator. Alex300wpm synthesizes exact real-tree strings as intentional diegetic speech; it is not a VoiceOver/tester recording. Music ducks9dB. Three local Kokoro82M auditions(af_heart,am_michael,bf_emma) remain in launch/voice-auditions/. No human narrator quality or listening approval claimed; Mix B withheld. Optional teaser omitted. V2 replaces the caption-probe scene, repeated generations, six-icon overview, four-track card and roadmap montage to stay179s. Future paid disabled-tester validation remains on the honesty card.

Music:“Digital Lemonade” — Kevin MacLeod, [incompetech.com](https://incompetech.com/music/royalty-free/), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. End card retains credit. Original synthesized SFX:MIT; Space Grotesk:OFL. Full notices:CREDITS.md.

The captain owns listening approval, any upload and submission. No accounts, credits, new models or deployments. V2 introduces film/docs changes only.
