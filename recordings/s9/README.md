# Lift final film and track cuts

[Captioned project explainer, review copy](lift-explainer-review.mp4) · [WebVTT](lift-explainer.vtt) · [Text transcript](lift-explainer-transcript.txt).

The full **1920×1080, 30fps H.264/AAC master is 3:59** and stays outside Git at:
`/Users/vasu/Desktop/lift-ops/final/lift-explainer.mp4`.
The committed main review copy is 1280×720. The four committed track cuts are 1080p and have the same local originals under `/Users/vasu/Desktop/lift-ops/final/`.

| Cut | Duration | Caption / text / source-timed edit |
| --- | ---: | --- |
| [T1](t1.mp4) | 54.6s | [VTT](t1.vtt) · [Transcript](t1-transcript.txt) · [Chapters](t1-chapters.json) |
| [T2](t2.mp4) | 75.9s | [VTT](t2.vtt) · [Transcript](t2-transcript.txt) · [Chapters](t2-chapters.json) |
| [T3](t3.mp4) | 51.7s | [VTT](t3.vtt) · [Transcript](t3-transcript.txt) · [Chapters](t3-chapters.json) |
| [T4](t4.mp4) | 82.1s | [VTT](t4.vtt) · [Transcript](t4-transcript.txt) · [Chapters](t4-chapters.json) |

This is an edited explainer made from real committed proof recordings and screenshots. No generated product UI, stock imagery or substituted browser text. Editorial captions/titles sit outside the intact source footage. Captures are not one simultaneous live session. Source recordings retain their failures/disclosures; excerpts and playback speeds are recorded in [the edit map](lift-explainer-chapters.json), [source hashes](sources.json) and [editable story](../../scripts/s9/story.json). T4 retains its whole continuous source recording at a disclosed 1.6× speed; its opening reuses the main film’s idea shot. The owner Approve/Undo segment is retained continuously at disclosed 2× playback.

## Claim → footage

Times below refer to the main film, not source-clip time. Use the linked source ledgers for the original exact timestamps and limitations.

| Claim / scene | Main time | Source proof |
| --- | --- | --- |
| People face missing labels / keyboard barriers; 95.9% detected homepage failures | 00:00–00:10 | Real owner-report footage; on-screen citation to [WebAIM Million 2026](https://webaim.org/projects/million/). Statistic concerns automated homepage findings, not all disability experiences. |
| L1 task evidence, 0%-start, actual owner Approve/Undo | 00:18–00:46 | [S2 owner flow](../s2/owner-approve-undo.mp4), [ledger](../s2/README.md). Browser probes, not a real screen reader or disabled tester. |
| L2 bad canary rejected; model yield and real lineage | 00:46–01:13 | [S3 gate/drafts/lineage](../s3/README.md). Deliberate canary labelled; ten-draft run 1 pass/9 rejections; main run hybrid. |
| Actual native Flagsmith result, exact approval and completed allocation | 01:13–01:41 | [S3 native screenshots, terminal and API](../s3/README.md). SIMULATED conversions; G1 template-fallback champion; recorded approval is a disclosed harness stand-in. |
| L3 calm mode, public motor targets and current in-flow Undo/Keep always | 01:41–02:13 | [S4 proof](../s4/PROOF.md). SIMULATED raw-event replays enter the real detector; actual Flagsmith evaluation. |
| Passport, accessibility-tree agent task, deploy guard | 02:13–02:36 | [S5 proof](../s5/README.md), [passport measured off/on/off](../s5/preferences-v2/README.md). Bounded checkout task and local deploy; guard stages at 0%. |
| Easy read, generated captions and talk-to-buy confirmation | 02:36–02:52 | [S6 proof](../s6/PROOF.md). Typed shared agent path; no physical microphone validation. |
| Self-hosted cold start and same-visitor flag delivery | 02:52–03:11 | [T3 source clips](../t3-t4/README.md). Real local OSS instance and SDK; Postgres evaluation warehouse. |
| CLI-backed skill lifecycle | 03:11–03:30 | [T4 full source](../t3-t4/t4-skill-run.mp4), [measured full-agent usage](../../skills/flagsmith-a11y-experiment/TOKENS.md). Skill-file footprint −18.8% is the separate orchestrator PR #16 comparison. |
| Conservative generalisation; small ordinary-site gains; unjudgeable pages skipped | 03:30–03:43 | Private 16-site summary supplied by orchestrator: introduced violations24→0, gate failures5→1. Background is explicitly an **illustrative training-site capture**, not private evaluation footage. No private target list is published. |
| SIMULATED traffic, Hindi off, CSP and human-testing limits | 03:43–03:51 | [S6 limits](../s6/PROOF.md), [S5 limits](../s5/README.md), [README](../../README.md#honest-limits). |
| Close: inspect and reuse the project | 03:51–03:59 | Real completed-run timeline screenshot from [S8](../s8/README.md). |

Current dashboard proof: [desktop](dashboard-desktop.png) · [320px mobile](dashboard-mobile.png) · [image scan](dashboard-media-review.json). These are actual local Chromium screenshots; historical results remain labelled SIMULATED.

## Accessibility, verification and hygiene

Free local narration: macOS `say`, Samantha, 165 words/minute. Every cut has burned captions plus WebVTT and text. Caption text is white 43px on opaque black (21:1), up to two lines. Titles/disclosures are white on #111827 (~17.7:1). No flashing effects are authored; hard scene cuts are at least five seconds apart. Full-duration coarse mean-luminance screening and frame inspection supplement the source review; they are not certified PSE analysis. Original inaccessible UI is intentionally visible as evidence.

[Delivery/scan metadata](delivery.json) and [security review](security-review.json) bind the retained files to SHA-256 hashes. Each final encode, including the 720p copy, is OCR-scanned at 2fps plus scene changes, with at most two OCR processes. Raw scans are retained alongside the review. The raw scanner may set `ok: false` for intentional screenshot/end-frame holds or short email-shaped ASCII coincidences inside compressed packets. Those flags are explained by packet position and metadata/private-value review, not silently suppressed or described as zero raw hits. No detected visible personal emails, keys, configured private values or private metadata are retained.

All captures here predate S9 and come from committed proof; S9 made no full-screen capture or personal-browser recording. Final assembly/OCR ran at nice15 under the shared load limit. No public video-host upload, form submission, post, merge or deploy was performed. [Captain’s remaining steps](../../docs/submission/CHECKLIST.md).

[Rebuild instructions](../../scripts/s9/README.md). Local raw attempts, initial scan and diagnostic logs remain under `/Users/vasu/Desktop/lift-ops/proofs/s9/`.

Final OCR review: the 720p review copy has two raw matches at143.1s/143.6s for the exact documented synthetic checkout address `agent@example.test` (S5’s existing allowlist). Both frames were re-extracted and re-OCRed. No other pattern or configured private value matched; no personal address is allowlisted. The raw hit records remain intact and the security assessment distinguishes benign test data from unresolved findings.
