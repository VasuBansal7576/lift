# Lift launch films

Recommended narrated film: **[Lift v3](lift-launch-v3-review.mp4)**, 2:49.5. Six chapter signposts explain the drafts, approval, Persona attempts and Flagsmith routing. [Captions](lift-launch-v3.vtt) · [Audio-described transcript](lift-launch-v3-transcript.txt) · [Voice auditions](../../video-v3/evidence/voice-auditions.md) · [QA](validation-v3.json) · [Source and proof](../../video-v3/PROOF.md).

V2 remains the fallback. The track cuts below are unchanged; narrated T1/T2 cuts were deferred to finish the master review first.

**[Watch launch v2 (2:59)](lift-launch-v2-review.mp4)** · [Captions](lift-launch-v2.vtt) · [Audio-described transcript](lift-launch-v2-transcript.txt) · [Source and review](../../video-v2/README.md) · [Validation](validation-v2.json).

V2 adds the Persona Panel and24s Guardrail: per-need scorecard, exact approval refusal, Flagsmith override and same visitor→Order confirmed. Panel and Guardrail are SIMULATED; exact task, wide intervals, unknowns and historical workflow scope remain disclosed.

| Track | Cut | Captions | Audio-described transcript |
| --- | --- | --- | --- |
| T1 experiment + Guardrail,61.5s | [Watch](t1-v2-review.mp4) | [VTT](t1-v2.vtt) | [Text](t1-v2-transcript.txt) |
| T2 agent + approval,65s | [Watch](t2-v2-review.mp4) | [VTT](t2-v2.vtt) | [Text](t2-v2-transcript.txt) |
| T3 self-hosted,53.5s (v1) | [Watch](t3-review.mp4) | [VTT](t3.vtt) | [Text](t3-transcript.txt) |
| T4 Agent Skill,51s (v1) | [Watch](t4-review.mp4) | [VTT](t4.vtt) | [Text](t4-transcript.txt) |

V1 fallback: [film](lift-launch-A-review.mp4), [captions](lift-launch-A.vtt), [transcript](lift-launch-A-transcript.txt), [validation](validation.json), [original source/proof](../../video/PROOF.md). Full1080p masters stay in the captain’s local lift-ops/launch folder. Each review copy is under25MiB. Nothing uploaded or submitted.

Editable v2: [rebuild](../../video-v2/README.md), [claims](../../video-v2/evidence/claims.json), [crop receipts](../../video-v2/evidence/v2-crops.json), [credits](../../video-v2/CREDITS.md). Music:“Digital Lemonade” — Kevin MacLeod, [incompetech.com](https://incompetech.com/music/royalty-free/), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. Mix A only; exact-tree speech, no narrator.

## Master scene ledger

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
