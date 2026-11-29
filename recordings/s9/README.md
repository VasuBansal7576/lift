> Superseded by the [launch film](../../recordings/launch/README.md). This directory preserves the earlier S9 cut and its audit history; use the new Mix A for review and submission.

# Lift final film and track cuts

[Captioned project explainer, review copy](lift-explainer-review.mp4) · [WebVTT](lift-explainer.vtt) · [Text transcript](lift-explainer-transcript.txt).

The **1920×1080, 30fps H.264/AAC master is 3:59** and stays outside Git at `/Users/vasu/Desktop/lift-ops/final/lift-explainer.mp4`. The committed main review copy is 1280×720. The four committed track cuts are 1080p; their local originals have the same names under `/Users/vasu/Desktop/lift-ops/final/`.

| Cut | Duration | Caption / text / source-timed edit |
| --- | ---: | --- |
| [T1](t1.mp4) | 61.6s | [VTT](t1.vtt) · [Transcript](t1-transcript.txt) · [Chapters](t1-chapters.json) |
| [T2](t2.mp4) | 79.8s | [VTT](t2.vtt) · [Transcript](t2-transcript.txt) · [Chapters](t2-chapters.json) |
| [T3](t3.mp4) | 65.0s | [VTT](t3.vtt) · [Transcript](t3-transcript.txt) · [Chapters](t3-chapters.json) |
| [T4](t4.mp4) | 89.1s | [VTT](t4.vtt) · [Transcript](t4-transcript.txt) · [Chapters](t4-chapters.json) |

This revised explainer uses **enlarged, held frames from real committed recordings and screenshots**. Each normal UI detail fills 1920×830, or 76.85% of the frame. An outline points to the relevant evidence. A slight one-second zoom-out settles into at least three seconds of still reading time. The original continuous recordings remain linked below; selected frames are not represented as a continuous live session. Editorial title, end and limits cards are plain text. No product UI or application text is fabricated.

The [edit map](lift-explainer-chapters.json), [source hashes and geometry](sources.json) and [editable story](../../scripts/s9/story.json) record the source time and actual crop for each detail. The T4 clip magnifies selected steps from the [complete continuous job](../t3-t4/t4-skill-run.mp4), including its unsafe rejection and disclosed approval harness. It does not hide that simulated traffic and a harness supplied the recorded results/approval.

## Claim → footage

Main-film times below are rounded; the chapter JSON gives exact boundaries and source timestamps.

| Claim / scene | Main time | Source proof and limits |
| --- | --- | --- |
| Name and one-line promise | 00:00–00:03 | Plain high-contrast title card. |
| Missing labels / keyboard barriers; 95.9% detected homepage failures | 00:03–00:13 | Real report; on-screen [WebAIM Million 2026](https://webaim.org/projects/million/) citation. Automated homepage findings, not all disability experiences. |
| Idea, task evidence, actual owner Approve/Undo | 00:13–00:40 | [S2 owner flow](../s2/owner-approve-undo.mp4), [ledger](../s2/README.md). SIMULATED browser probes, not a disabled tester. |
| “Image” → useful descriptions, next to actual images | 00:40–00:54 | [Saved image/caption probes](../../docs/evidence/s2/local-vision/samples.json), [comparison](../../docs/evidence/s2/local-vision/report.html), [unnamed-image tree excerpt](assets/w3c-before-tree.txt). Accessibility-tree/screen-reader-style presentation, **not a real screen reader**. The after text is proposed output from the saved probes, not proof those probes applied website alt text. |
| Bad canary rejected; model yield and generation lineage | 00:54–01:21 | [S3 gate/drafts/lineage](../s3/README.md). Deliberate canary labelled; ten-draft run 1 pass/9 rejections; main run hybrid. |
| Native Flagsmith result, exact approval, completed 100% / 0% allocation | 01:21–01:49 | [S3 screenshots, terminal and API](../s3/README.md). SIMULATED conversions; G1 template-fallback champion; approval is a disclosed harness stand-in. |
| Calm mode, motor targets and visible Undo / Keep always | 01:49–02:21 | [S4 proof](../s4/PROOF.md). SIMULATED raw-event replays enter the real detector; actual Flagsmith evaluation. |
| Passport, agent task, deploy guard | 02:21–02:33 | [S5 proof](../s5/README.md), [passport off/on/off](../s5/preferences-v2/README.md). Bounded checkout task and local deploy; guard stages at 0%. |
| Dense → plain paragraph, AI-simplified label, W3C caption frame | 02:33–02:47 | [S6 proof](../s6/PROOF.md), [unaltered before-frame provenance](assets/provenance.json). The after shot enlarges two real regions from the same saved page: paragraph and warning. Generated wording/captions may contain errors. |
| Talk-to-buy confirmation | 02:47–02:55 | [S6 proof](../s6/PROOF.md). Typed shared agent path; no physical microphone validation. |
| Self-hosted cold start and same-visitor flag delivery | 02:55–03:15 | [T3 recordings](../t3-t4/README.md). Real local OSS instance and SDK; Postgres evaluation warehouse. |
| CLI-backed skill lifecycle | 03:15–03:33 | [T4 full source](../t3-t4/t4-skill-run.mp4), [measured full-agent usage](../../skills/flagsmith-a11y-experiment/TOKENS.md). File footprint −18.8% is the separate orchestrator PR #16 comparison. |
| Conservative generalisation; small ordinary-site gains; unjudgeable pages skipped | 03:33–03:47 | Private 16-site summary supplied by orchestrator: new violations 24→0, gate failures 5→1. Plain summary card, not fabricated evaluation UI. No private target list is published. |
| SIMULATED traffic, Hindi off, CSP and human-testing limits | 03:47–03:55 | [S6 limits](../s6/PROOF.md), [S5 limits](../s5/README.md), [README](../../README.md#honest-limits). |
| Repository, all four Toggle Wars tracks, MIT | 03:55–03:59 | Plain high-contrast end card. |

Current dashboard proof: [desktop](dashboard-desktop.png) · [320px mobile](dashboard-mobile.png) · [image scan](dashboard-media-review.json). Historical results remain labelled SIMULATED.

## Accessibility, verification and hygiene

Free local narration remains macOS `say`, Samantha, 165 words/minute. Every cut has burned captions plus WebVTT and text. Captions are white 43px on opaque black (21:1), up to two lines. Titles/disclosures are also white on black. Every UI detail holds at least four seconds, including its one-second move. No flashing effects are authored. Full-duration coarse mean-luminance screening supplements frame inspection; it is not certified PSE analysis. Original inaccessible UI is intentionally visible as evidence.

[Reading geometry and holds](readability.json) and [encoded key-text checks](encoded-legibility.json) retain the framing measurements. OCR is a diagnostic, not a legibility certificate: the recognizer missed “AI-simplified” and the W3C subtitle, so those actual full-size encoded frames were visually checked. The genuine warning and subtitle are visible.

[Delivery metadata](delivery.json), [accessibility review](accessibility-review.json) and [security review](security-review.json) bind the retained files to SHA-256 hashes. Every final encode, including the 720p copy, is OCR-scanned at 2fps plus scene changes, sequentially with at most two OCR processes. Raw scan results remain intact. Intentional still holds can flag the freeze detector; compressed-byte pattern matches receive a separate packet/metadata/private-value review. No unresolved visible personal emails, keys, configured private values or private metadata are retained. Exact reviewed synthetic test data, if detected, is identified separately in the security report.

S9 made no full-screen or personal-browser capture. Assembly and OCR run at nice15 under the shared load limit. No public video-host upload, form submission, post, merge or deploy was performed. [Captain’s remaining steps](../../docs/submission/CHECKLIST.md).

[Rebuild instructions](../../scripts/s9/README.md). Raw attempts, visual review frames and diagnostics remain under `/Users/vasu/Desktop/lift-ops/proofs/s9/revision/`; the parent PROOF.md retains both delivery revisions and the v1 process exception.
