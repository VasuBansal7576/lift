# Lift launch film source

Editable HyperFrames film: 179 seconds, 1920×1080, 30 fps. Mix A combines music, original SFX and verbatim accessibility-tree speech. The project can also be opened in the HyperFrames desktop app. Three local Kokoro auditions are separate; the captain has not approved a narrator by ear.

Use Node 22+, Python 3, FFmpeg with libx264, and HyperFrames 0.9.106. The committed media and M4A mixes support a picture rebuild without Python audio packages or online services. No account or cloud render is required.

```sh
bash video/render-v1.sh /absolute/path/lift-launch-raw.mp4 final
bash video/run-heavy.sh python3 video/normalize-video.py /absolute/path/lift-launch-raw.mp4 /absolute/path/lift-launch-A.mp4
```

The first command builds the HTML, checks three samples per scene, and renders only when the check passes. To edit the composition, change the relevant generator (`cinema.py`, `cinema-final.py`, `s11-cut.py`, `final-polish.py` or `edits.py`), then run `python3 video/build.py`. Generated scenes are in `compositions/`; `timeline.json` records the exact master timings.

For a track, run `bash video/render-track.sh t1 /absolute/path/t1-raw.mp4`, then normalize it with the same command above. Replace `t1` with `t2`, `t3` or `t4`. The helper copies assets into an isolated local render project, checks it, and renders that same project. Editable entries and timing manifests are in `edits/`. Track check receipts go to `.hyperframes/check-reports/`; set `LIFT_LAUNCH_DIR` to place them elsewhere.

`run-heavy.sh` takes one of the shared Mac’s three global slots, waits for load ≤8, runs at nice 15, and releases the slot on exit. Its watchdog stops a job after 14 minutes. An optional ignored `.heavy-pause-until` file holds a quiet-window expiry as Unix seconds; waiting occurs before slot acquisition. Override `LIFT_HEAVY_SLOTS` on another machine. The FFmpeg wrapper caps codec threads at four and filter threads at two. Reviews use the fast preset; only `LIFT_ENCODE_STAGE=final` selects medium. Run one render at a time.

The source and crop receipts are in `evidence/`. The selected S11 clip measures **22.204855166 seconds**, displayed as **22.2s · this run**. Its newer request-clock capture is a separate 25.436-second run; those frames are not paired with the original ticker. The film also shows **19–26s (median–p90)** and **6/8 passed**: successful-preview percentiles from eight attempted public training URLs. That batch excludes audio export. See `evidence/s11/training-timing.json` and `capture-selection.json` for the exact scope. No comparative processing gain is asserted.

SQLite is public training. Generated names require owner review. Experiment traffic, replayed need signals and the live shop are labelled **SIMULATED**. Alex at 300 wpm synthesizes exact real-tree strings; this is not VoiceOver or a disabled-tester recording. Real captures receive only declared crops, playback changes, holds and camera framing. The source export is an exact reflowed attribute excerpt, not an external GitHub PR.

For an audio rebuild, install NumPy in a private venv, run `make-audio.py` through the heavy wrapper, encode `assets/audio/mix-A.wav` to 320k AAC, then run `mix-cut.py t1` through `t4`. Intermediate mix WAVs stay ignored. Capture-preparation helpers require the captain’s original proof material; the committed derived media are sufficient for the picture rebuild.

`captions.py` writes WebVTT and audio-described transcripts to the local ops launch directory. `review-encode.py` creates one-second/cut sheets and checks every WebAIM-number frame. `review-track.py` checks each cut. `scan-encode.py` samples every final encode at 2 fps plus scene boundaries with one OCR process, and checks raw strings and exact private configuration values. The final measurements and file hashes are in [validation.json](../recordings/launch/validation.json); the review history is in [PROOF.md](PROOF.md). The captain’s ear review remains necessary.

Music: “Digital Lemonade” — Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited. Original synthesized SFX are MIT. Space Grotesk is OFL. Full notices: [CREDITS.md](CREDITS.md).
