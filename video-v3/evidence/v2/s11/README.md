# S11 footage — ready for S10

`docs.flagsmith.com-instant.webm`: continuous 1920×1080 Playwright video (fresh context, DPR 2). **Silent browser recording**: use the separate real-tree speech exports below at the timeline positions. No cuts conceal failures.

| Time from recorder start | What is real on screen |
|---|---|
| 0.1s | Local URL-entry UI |
| 1.1s | Public docs.flagsmith.com URL submitted |
| 16.9s | Full gate result and owner report ready |
| 17.2–35.6s | Before speech playback |
| 35.6–53.8s | After speech playback |
| 53.8–55.8s | Original/candidate screenshot preview |

The audit tool measured **15.2447 seconds** end to end, including eight full axe passes and audio export. UI time from submission to report-ready is **15.8458 seconds**. This run prepared **zero repairs**, and both 18.1-second audio clips are identical. Use this as proof of URL entry, streaming, gate, waveform/transcript and actual audio — **not as proof of an improvement on Flagsmith Docs**. The report says no improvement is claimed.

- `docs.flagsmith.com-before-listen.wav`, `docs.flagsmith.com-after-listen.wav`: Samantha, macOS say, 300 wpm. Text comes only from Chromium CDP Accessibility.getFullAXTree.
- Matching `*-listen.txt`: exact utterances, no hand-written narration.
- `docs.flagsmith.com-timeline.json`: machine timestamps and stage timings.
- `*-entry.png`, `*-timing.png`, `*-hear.png`, `*-preview.png`: full clean page-area screenshots.
- `docs.flagsmith.com-instant-secret-scan/scan.json`: 108 sampled frames (~2 fps plus scene changes), plus standalone screenshots/transcripts; one OCR process; **no token/email/key hits**.

An earlier zero-byte `page@…webm` is a cancelled failed UI attempt, not usable footage. It is not committed or represented as successful evidence.

All scans are local and read-only. No public deploy, form submission, login or real-site approval/rollout happened. Further footage will be appended after validation.

## Real name changes — ready for S10

These recordings are continuous 1920×1080, DPR 2, silent Playwright video with separately exported actual-tree audio. No forms were submitted and no public traffic was enabled.

| Recording | Gate/result | Before playback starts | After playback starts | Exact opening change |
|---|---|---:|---:|---|
| `www.flagsmith.com-instant.webm` | Passed; 32 → 6 detected axe node/rule findings; 26 prepared operations; tree probe failed → passed | 23.493s | 38.176s | `link; image` → `flagsmith api, link` |
| `www.sqlite.org-instant.webm` | Passed; 27 → 25 detected axe node/rule findings; 2 prepared names; tree probe failed → passed | 19.309s | 37.344s | `link; link` → `Try it live!, link; fiddle, link` |

The before/after excerpts start at the same proposed repair target in each real page's Chromium tree. Their suffixes can end at different nodes because speech is bounded to ~12–20s using actual duration. There is no hand-written speech.

- Flagsmith's new `flagsmith api` name was inferred from that link's URL, not human verified. The owner report marks URL-derived labels for review. Do not imply that all names or all barriers were solved.
- SQLite's `Try it live!` came from adjacent visible page text; `fiddle` came from its destination URL. Both are reviewable generated labels. SQLite is an additional declared public training page chosen after read-only discovery; it is **not held out**.
- `www.flagsmith.com-transcript.diff` and `www.sqlite.org-transcript.diff`: exact transcript diff, split on utterance separators only. Matching WAV/TXT exports and `*-timeline.json` files are beside them.
- Secret scans: `www.flagsmith.com-instant-secret-scan/scan.json` (108 sampled frames), `www.sqlite.org-instant-secret-scan/scan.json` (112 frames). ~2 fps plus scene changes; one OCR process; zero flagged files, including screenshots/transcripts.

### Timing qualification for these first clips

The first clips' report uses an **audit** clock that begins after the instant server allocated its browser/context. Its wording overstates inclusion of that setup; this has been corrected in the code to measure the whole local request. Use the continuous UI timestamps for film timing: Flagsmith **22.205s** submission → report ready; SQLite **17.868s**; Docs **15.846s**. Do not present these as median/p90 or claim 100×. Final recordings will use the corrected request clock.
