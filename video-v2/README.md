# Lift launch v2 source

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

Final review copies and measurements: [Film evidence](../docs/evidence/README.md#films), [v2 validation](../recordings/launch/validation-v2.json), [Source review](PROOF.md). Every final v2 encode is scanned separately at 2fps plus edits and checked by file hash. All speech is verbatim real-tree synthesis by Alex at 300wpm; Mix A has no narrator. Captions use source WAV timings and are checked against Whisper. Human listening review remains necessary.

The delivery QA helpers use the capture machine’s configured output paths. After placing the three final encodes and render/check receipts there, run `bash video-v2/finish-v2.sh` for actual-mix ASR, review encodes and six serial privacy scans. Then run `python3 video-v2/verify-v2.py` (one JSON result) and `python3 video-v2/write-ledger-v2.py`. The verifier normalizes Whisper's single token “checkbox” to “check box”; all other speech words must match in order. The proof writer records the contact sheets already inspected by the editor; it does not perform visual inspection itself. Source speech/caption timings are separate from ASR timestamps.

Music: “Digital Lemonade” — Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/)), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. Original synthesized SFX: MIT. Space Grotesk: OFL. Full notices: [CREDITS.md](CREDITS.md).
