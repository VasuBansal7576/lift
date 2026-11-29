# Lift launch film source

Editable HyperFrames film, local assets, paused GSAP timelines. Mix A uses music, original SFX and verbatim accessibility-tree speech. The editable project can also be opened in the HyperFrames desktop app. Kokoro auditions are separate; no narrator was approved by ear.

Use Node22+, Python3, FFmpeg with libx264, and HyperFrames0.9.106. The packaged M4A mixes and media allow a picture rebuild without Python audio packages or online services. No accounts, credits or cloud renders.

```sh
python3 video/build.py
bash video/run-heavy.sh npx --yes hyperframes@0.9.106 check video --json
LIFT_ENCODE_STAGE=final bash video/run-heavy.sh npx --yes hyperframes@0.9.106 render video --workers 1 --fps 30 --quality delivery --crf 18 -o lift-launch-raw.mp4
bash video/run-heavy.sh python3 video/normalize-video.py lift-launch-raw.mp4 lift-launch-A.mp4
```

For a gated render, `bash video/render-v1.sh /absolute/path/out.mp4 final` builds, checks scene samples, and renders only when the check passes.

`run-heavy.sh` uses the shared Mac's three global slots, checks load≤8, runs at nice15, and releases on exit. It stops a job after14minutes. Override `LIFT_HEAVY_SLOTS` on another machine. `video/bin/ffmpeg` caps all encoder/decoder threads at4 and filter threads at2; review encodes use fast, `LIFT_ENCODE_STAGE=final` uses medium. One render at a time.

For a track, run `bash video/render-track.sh t1 /absolute/path/t1-raw.mp4`. It creates an isolated local render project with copied assets, checks it, then renders that same project. The editable entry files remain in `edits/`. `edits/*.json` contain exact shot timings. Do not rebuild `build.py` over manual scene changes without porting them into the corresponding source generator first.

Capture-preparation helpers require the captain’s original ops proofs; the committed derived assets are sufficient for the picture rebuild.

`timeline.json` and `evidence/` record scope, times, source hashes and limitations. S11's22.205 seconds is a single continuous URL-submission→report-ready UI measurement, one observed first-pass UI duration. The later request-clock capture is a separate25.436s run; its frames are not paired with this ticker (see `evidence/s11/capture-selection.json`). The on-screen distribution is19–26s(median–p90) across8attempted training sites;6passed and2failed, so the percentiles cover successful previews only. That batch excludes audio export. SQLite is public training. Generated names require owner review. Experiments, replayed need signals and the live shop are labelled SIMULATED. Actual tree speech is synthesized Alex at300wpm, not VoiceOver or a disabled tester recording. Real screenshots/recordings remain unmodified except declared crops, speed and editorial camera framing. Export diff is an exact reflowed excerpt, not a real GitHub PR.

Audio rebuild: install NumPy in a private venv, then run `make-audio.py` through the heavy wrapper, encode `assets/audio/mix-A.wav` to320kAAC, and run `mix-cut.py t1` through t4. WAV mix intermediates stay ignored. `captions.py` writes matching VTT and audio-described transcript alternatives to the ops launch directory. `review-encode.py` produces1fps/cut sheets and checks every numeric-shot frame. `scan-encode.py` OCRs every final encode at2fps+cuts with one process. The sampled source/layout gates and encoded checks do not substitute for the captain’s final visual/ear review.

Music: “Digital Lemonade” by Kevin MacLeod, [incompetech.com](https://incompetech.com/music/royalty-free/), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. Original synthesized SFX are MIT. Space Grotesk is OFL; its licence is included. See [CREDITS.md](CREDITS.md).
