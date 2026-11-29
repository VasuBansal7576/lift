# Film source and rebuilds

Watch the [narrated v3 film on YouTube](https://youtu.be/bmwSKElfaaY), or use the [repository review copy](../recordings/launch/lift-launch-v3-review.mp4), [captions](../recordings/launch/lift-launch-v3.vtt) and [audio-described transcript](../recordings/launch/lift-launch-v3-transcript.txt). The submitted film is 2:49 (exact delivery 2:49.5).

| Version | Use | Review and verification |
| --- | --- | --- |
| v3, narrated | Current film; six chapter signposts | [Review](../recordings/launch/lift-launch-v3-review.mp4), [validation](../recordings/launch/validation-v3.json) |
| v2, music-only | Fallback; 179 seconds | [Review](../recordings/launch/lift-launch-v2-review.mp4), [validation](../recordings/launch/validation-v2.json) |
| v1, music-only | Original; 179 seconds | [Review](../recordings/launch/lift-launch-A-review.mp4), [validation](../recordings/launch/validation.json) |

The physical source folders stay at `video/`, `video-v2/` and `video-v3/` so their relative media paths and rebuild helpers keep working. Run commands from the repository root. Each helper takes a shared heavy-job slot, checks load ≤8, runs at nice 15 and stops at 14 minutes; run one job at a time.

## Rebuild v3

The v3 film keeps the v2 evidence and explains what each step means. Six persistent chapter labels follow the story from a missing form label to a per-need fallback. Plain captions explain the drafts, approval terminals, Persona attempts, experiment card and Flagsmith diagram.

The v2 source and all v2 deliveries remain the fallback. This project rebuilds from a frozen snapshot of the selected v2 scene HTML in `evidence/v2-source.json`. It never runs or writes a v2 generator, and does not depend on the older project folder remaining in place. Native footage keeps its authored v2 playback and source clocks, with declared final-frame holds when a spoken explanation needs more time. The opening ten seconds retain the original scenes and complete soundtrack, with the new chapter label. Delivery normalization and AAC encoding apply to the whole mix. Narration begins afterwards.

Use Node 22+, Python 3.11, FFmpeg/libx264, and HyperFrames 0.9.106. No account, API key or credit is used. The committed audio and captions are sufficient for a picture rebuild:

```sh
python3 video-v3/build.py
bash video-v3/run-heavy.sh npx --yes hyperframes@0.9.106 check video-v3 --no-cache --json
bash video-v3/render.sh /absolute/path/v3-raw.mp4 final
bash video-v3/run-heavy.sh python3 video-v3/normalize-video.py /absolute/path/v3-raw.mp4 /absolute/path/lift-launch-v3.mp4
```

The heavy wrapper takes one global slot, waits for load ≤8, runs at nice 15 and stops jobs at 14 minutes. It caps encoding at four threads, filters at two and rendering at one worker. Run jobs serially.

An audio rebuild needs the free Kokoro ONNX model and voices at the standard HyperFrames cache paths. `voices.py` generates six matched auditions, scores UTMOS22 strong and measures Whisper small.en word error rate. The highest predicted MOS among voices with WER ≤5% is selected; WER breaks an exact tie. This is an automatic naturalness proxy, not a human listening study. The predictor code and weights total about 400 MiB; the private runtime is about 600 MiB. Whisper small.en is about 462 MiB. Each fits below the 3 GB limit. Public downloads need no sign-in.

Set `LIFT_WHISPER_MODEL` to a complete faster-whisper small.en model directory, and `LIFT_V3_OPS` to your private output directory. In a private Python environment install `torch==2.6.0 torchaudio==2.6.0 kokoro-onnx==0.6.1 soundfile pillow faster-whisper`. Through the heavy wrapper, run `voices.py`, `narrate.py`, then `audio.py` and `recaption.py`. `narrate.py` re-synthesizes each line near 155 words per minute, then derives the picture duration from its actual recording. No voice time-stretch is used. `audio.py` adds gentle EQ/compression, a deterministic −62 dBFS room-tone floor, and 10 dB music ducking under speech. It copies the lossless decoded original opening ten seconds in `assets/audio/cold-open-v2.wav`.

`qa.py MASTER OUTPUT_DIR` makes 1 fps and scene-change contact sheets and measures an engineering flash screen. Run these helpers in the audio Python environment. An editor must inspect the sheets. `scan-encode.py MASTER OUTPUT_DIR` scans 2 fps plus scene boundaries with one Tesseract process. `asr-final.py MASTER REPORT.json` transcribes the actual encoded mix. `normalize-video.py` measures and targets −14 LUFS with true peak ≤−1 dBTP. See the final review ledger for observed results and limits.

All original evidence boundaries remain: simulated constrained agents, no human conversion claim, unknown low vision, tiny per-need samples, earlier approval footage disclosed, source changes requiring owner review, and no compliance claim. The 16-site result counts newly introduced violations only.

Music: “Digital Lemonade” by Kevin MacLeod, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited. Full notices and original evidence: [credits](README.md#credits-and-licences), [preserved v2 evidence](../video-v3/evidence/v2/film-ledger.json). Kokoro-82M is Apache 2.0; Kokoro ONNX and SpeechMOS are MIT. [SpeechMOS](https://github.com/tarepan/SpeechMOS/tree/v1.2.0) reimplements the [UTMOS22 naturalness predictor](https://github.com/sarulab-speech/UTMOS22). Caption placement was informed by the local HyperFrames caption-clip-wipe registry component, adapted to plain sentence case and local assets.

## Rebuild v2

The 179-second v2 adds a 24-second Lift Guardrail sequence and a seven-second Persona Panel. The original v1 project remains under `video/`; its masters, review copies, captions and validation are preserved. T1 and T2 have revised 61.5-second and 65-second cuts. T3/T4 keep their verified v1 cuts.

Use Node 22+, Python 3, FFmpeg/libx264 and pinned HyperFrames 0.9.106. All rendering is local; no account is required. Run from the repository root:

```sh
bash video-v2/render-v1.sh /absolute/path/lift-launch-v2-raw.mp4 final
bash video-v2/run-heavy.sh python3 video-v2/normalize-video.py /absolute/path/lift-launch-v2-raw.mp4 /absolute/path/lift-launch-v2.mp4
```

`render-v1.sh` retains the baseline helper filename, but builds and checks **only video-v2**. `build.py` applies the baseline design generators, then `v2-scenes.py`, writes the 179-second root and invokes `edits.py`. The v1 project is not called or modified. Exact timings are in `timeline.json` and `edits/t1.json`/`t2.json`.

For a cut, run `bash video-v2/render-track.sh t1 /absolute/path/t1-v2-raw.mp4`, then normalize it with the command above. Use `t2` for the other revised cut. Checks and renders use the same isolated project copy; receipts are in `.hyperframes/check-reports/`. Set `LIFT_LAUNCH_DIR` to relocate the check reports.

The wrapper takes one shared heavy-job slot, waits for one-minute load ≤ 8, runs at nice 15 and releases the slot on exit. A 14-minute watchdog keeps each slot below 15 minutes. Codec threads are capped at 4, filters at 2, render workers at 1. Review encodes use fast; final master uses medium. Run one render at a time.

The committed derived media and M4A mixes are sufficient for a picture rebuild. An audio rebuild needs NumPy in a private venv and the included speech WAVs: run `make-audio.py` through the wrapper, encode `assets/audio/mix-A.wav` to 320k AAC as `mix-A.m4a`, then run `mix-cut.py t1` and `t2` through the wrapper. Capture preparation requires the original proof inputs. `prepare-v2.py` records every new crop, excerpt and frame hold in `evidence/v2-crops.json`.

The Guardrail is a **separate SIMULATED self-hosted rehearsal**, not the Cloud experiment that reports the 800-identity belief. The final calibrated scorecard has B 0/1 versus A 1/1 for screen-reader and keyboard attempts, wide posterior intervals and **Not enough data**. It proposes a safety fallback, not a statistical winner. After one second of native dashboard context, the movie magnifies exact native column pixels; gaps, labels and red outlines identify the editorial framing. No outcome or UI text is reconstructed. The approval excerpt is the historical workflow with an earlier scorecard; a recording harness stands in for the owner. Demo B intentionally uses a pointer-only button. The Panel observations and actual flag routing are real within that simulation. Same-identity routing is genuine local SDK evaluation, no forced variant. The B state and final confirmation have declared holds.

The Persona Panel's exact line is “5 of your customers tried to buy;0 could not;1 not yet measurable.” Its actual task is **open cart and reach checkout**, not purchase. Four representative attempts complete; low vision exhausts a search budget. These are simulated constrained agents, not disabled-user research or measured conversions. There is no staged shop failure.

The URL shot retains the 22.204855166-second selected UI run and its on-screen 19–26s training context: median–p90 among 6 successful previews of 8 attempted public training URLs. Two failures remain disclosed. That benchmark excludes audio export; the selected UI run includes it. No comparative processing gain is claimed.

Final review copies and measurements: [Film evidence](../docs/evidence/README.md#films), [v2 validation](../recordings/launch/validation-v2.json), [Source review](README.md#rebuild-v2). Every final v2 encode is scanned separately at 2fps plus edits and checked by file hash. All speech is verbatim real-tree synthesis by Alex at 300wpm; Mix A has no narrator. Captions use source WAV timings and are checked against Whisper. Human listening review remains necessary.

The delivery QA helpers use the capture machine’s configured output paths. After placing the three final encodes and render/check receipts there, run `bash video-v2/finish-v2.sh` for actual-mix ASR, review encodes and six serial privacy scans. Then run `python3 video-v2/verify-v2.py` (one JSON result) and `python3 video-v2/write-ledger-v2.py`. The verifier normalizes Whisper's single token “checkbox” to “check box”; all other speech words must match in order. The proof writer records the contact sheets already inspected by the editor; it does not perform visual inspection itself. Source speech/caption timings are separate from ASR timestamps.

Music: “Digital Lemonade” — Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/)), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. Original synthesized SFX: MIT. Space Grotesk: OFL. Full notices: [CREDITS.md](README.md#credits-and-licences).

## Rebuild v1

Editable HyperFrames film: 179 seconds, 1920×1080, 30 fps. Mix A combines music, original SFX and verbatim accessibility-tree speech. The project can also be opened in the HyperFrames desktop app. Three local Kokoro auditions are separate; human listening approval is pending.

Use Node 22+, Python 3, FFmpeg with libx264, and HyperFrames 0.9.106. The committed media and M4A mixes support a picture rebuild without Python audio packages or online services. No account or cloud render is required.

```sh
bash video/render-v1.sh /absolute/path/lift-launch-raw.mp4 final
bash video/run-heavy.sh python3 video/normalize-video.py /absolute/path/lift-launch-raw.mp4 /absolute/path/lift-launch-A.mp4
```

The first command builds the HTML, checks three samples per scene, and renders only when the check passes. To edit the composition, change the relevant generator (`cinema.py`, `cinema-final.py`, `s11-cut.py`, `final-polish.py` or `edits.py`), then run `python3 video/build.py`. Generated scenes are in `compositions/`; `timeline.json` records the exact master timings.

For a track, run `bash video/render-track.sh t1 /absolute/path/t1-raw.mp4`, then normalize it with the same command above. Replace `t1` with `t2`, `t3` or `t4`. The helper copies assets into an isolated local render project, checks it, and renders that same project. Editable entries and timing manifests are in `edits/`. Track check receipts go to `.hyperframes/check-reports/`; set `LIFT_LAUNCH_DIR` to place them elsewhere.

`run-heavy.sh` takes one of the shared Mac’s three global slots, waits for load ≤8, runs at nice 15, and releases the slot on exit. Its watchdog stops a job after 14 minutes. An optional ignored `.heavy-pause-until` file holds a quiet-window expiry as Unix seconds; waiting occurs before slot acquisition. Override `LIFT_HEAVY_SLOTS` on another machine. The FFmpeg wrapper caps codec threads at four and filter threads at two. Reviews use the fast preset; only `LIFT_ENCODE_STAGE=final` selects medium. Run one render at a time.

The source and crop receipts are in `evidence/`. The selected URL clip measures **22.204855166 seconds**, displayed as **22.2s · this run**. Its newer request-clock capture is a separate 25.436-second run; those frames are not paired with the original ticker. The film also shows **19–26s (median–p90)** and **6/8 passed**: successful-preview percentiles from eight attempted public training URLs. That batch excludes audio export. See `evidence/s11/training-timing.json` and `capture-selection.json` for the exact scope. No comparative processing gain is asserted.

SQLite is public training. Generated names require owner review. Experiment traffic, replayed need signals and the live shop are labelled **SIMULATED**. Alex at 300 wpm synthesizes exact real-tree strings; this is not VoiceOver or a disabled-tester recording. Real captures receive only declared crops, playback changes, holds and camera framing. The source export is an exact reflowed attribute excerpt, not an external GitHub PR.

For an audio rebuild, install NumPy in a private venv, run `make-audio.py` through the heavy wrapper, encode `assets/audio/mix-A.wav` to 320k AAC, then run `mix-cut.py t1` through `t4`. Intermediate mix WAVs stay ignored. Capture-preparation helpers require the original private captures; the committed derived media are sufficient for the picture rebuild.

`captions.py` writes WebVTT and audio-described transcripts to the configured local output directory. `review-encode.py` creates one-second/cut sheets and checks every WebAIM-number frame. `review-track.py` checks each cut. `scan-encode.py` samples every final encode at 2 fps plus scene boundaries with one OCR process, and checks raw strings and exact private configuration values. The final measurements and file hashes are in [validation.json](../recordings/launch/validation.json); the review history is in [PROOF.md](README.md#rebuild-v1). Human listening review remains necessary.

Music: “Digital Lemonade” — Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited. Original synthesized SFX are MIT. Space Grotesk is OFL. Full notices: [CREDITS.md](README.md#credits-and-licences).

## Credits and licences

**Music:** “Digital Lemonade” — Kevin MacLeod (incompetech.com). Creative Commons Attribution4.0 International, https://creativecommons.org/licenses/by/4.0/. Track: https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700010 . Download: https://incompetech.com/music/royalty-free/mp3-royaltyfree/Digital%20Lemonade.mp3 . Edited, filtered, ducked and faded for this film. Credit appears on every end card and in the repository README. Current primary catalogue record is saved under `evidence/v2/music-track.json`. 120BPM confirmed by local beat detection.

**Sound design:** original Lift synthesized thud, released with Lift’s MIT source. Its WAV is included; no third-party SFX are sampled.

**Typography:** Space Grotesk — Florian Karsten, SIL Open Font License1.1. Original font and licence stored in `assets/fonts/`. Source: https://github.com/google/fonts/tree/main/ofl/spacegrotesk .

**Animation runtime:** GSAP3.15.0, standard licence, https://gsap.com/community/standard-license/ . Local runtime includes its licence notice. HyperFrames0.9.106 renders the local HTML. The caption registry pattern was consulted and adapted to plain local typography.

**Product captures:** genuine Lift and Flagsmith recordings, with original source and crop offsets in `evidence/v2/asset-ledger.json` and `evidence/v2/v2-crops.json`. Lift is MIT. Flagsmith UI is shown for demonstration, with no implied endorsement. No synthetic product screenshots.

**Statistics:** © WebAIM, The WebAIM Million2026, https://webaim.org/projects/million/ . WHO fact sheet and legal primary sources are linked in `evidence/claims.json`.

V3 narrator and evaluation: Kokoro-82M, Apache 2.0, run locally through Kokoro ONNX (MIT). The selected voice is af_heart. [Kokoro model](https://huggingface.co/hexgrad/Kokoro-82M), [ONNX runtime wrapper](https://github.com/thewh1teagle/kokoro-onnx). Auditions use the six named stock voices; no voice cloning or account is involved.

Naturalness prediction: [SpeechMOS v1.2.0](https://github.com/tarepan/SpeechMOS/tree/v1.2.0), MIT; UTMOS22 strong derived weights, MIT. [UTMOS22](https://github.com/sarulab-speech/UTMOS22). Intelligibility: Whisper small.en through faster-whisper, MIT. Scores are automatic estimates, not human listening scores.

V3 room tone is a deterministic synthesized noise floor, not a recording of a person or room. Original signal code is MIT. No fabricated breaths are added.

V1/v2 also use the original synthesized tick and whoosh generated with fixed seeds by `make-audio.py`, under MIT. Space Grotesk is OFL 1.1; its licence text remains beside each font. Media source hashes, crop receipts and historical QA remain in each source folder’s JSON evidence. The original 120 BPM music beat detection and three local v1 narrator auditions are separate from v3’s selected narration.
