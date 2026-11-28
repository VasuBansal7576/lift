# S9 local film assembly

The edit uses only committed real product footage and screenshots. `story.json` records every shot, source in/out, playback speed, narration and disclosure. `render.py` adds editorial title/caption bands outside the intact footage; it does not synthesize or replace product UI. No browser, cloud narration, music service or model is called by this renderer.

Requirements: macOS `say` with Samantha, Python + Pillow, ffmpeg/ffprobe with libx264. Use a private virtual environment for Pillow if needed. No dependencies are added to the app. The full output stays outside Git:

```sh
uptime # wait if the 1-minute load exceeds 8
nice -n 15 python3 scripts/s9/render.py --out /absolute/private/output-directory
```

Use an **empty output directory for a revised story**. Existing per-scene audio and encodes are cached for resuming the same edit; the renderer does not automatically invalidate changed inputs. `--prepare-only` creates narration, cue images and the manifest without encoding. Track-only footage is excluded from the main cut.

Encoding: 1920×1080, 30fps, H.264/AAC, fast-start MP4. Narration: free local Samantha at 165 words/minute. Captions: white 43px on opaque black (21:1); title/disclosure text: white on #111827 (about 17.7:1). No flashing effects or transitions are added. Screenshot and end-frame holds are intentional, not missing captures. Every result gets a WebVTT, text transcript and source-timed chapter map.

The assembly writes the main cut and four track cuts. Make a small review copy of the main cut at 1280×720/CRF25; keep the 1080p master outside Git. Scan **each final encoded file**, including the review copy, before committing. `scripts/proof-scan.py` samples 2fps plus scene changes with at most two OCR processes. Its broad `strings` regex can match random bytes in compressed media, and its freeze detector flags intentional screenshots. Keep that raw report; review matches by packet position and verify actual metadata/private-value scans separately instead of silently suppressing them. A raw failure must be explained in the delivery manifest.

Source clips remain linked as continuous proof. The explainer is an edited presentation; its excerpts are not a claim that every feature ran in one uninterrupted session. The private sixteen-site evaluation is supplied by the orchestrator; the image behind that summary is an illustrative committed training-site capture, not private evaluation footage.
