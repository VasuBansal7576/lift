> Superseded by the [launch film](../../recordings/launch/README.md). This directory preserves the earlier S9 cut and its audit history; use the new Mix A for review and submission.

# S9 readable real-footage edit

`story.json` records narration, source timestamps, crop rectangles, highlights and hold weights. `render.py` extracts the **actual recorded frame** at each source timestamp, crops the relevant detail, and adds an outline. It does not redraw product UI or alter application text. These selected frames are deliberately held for reading; continuous source clips remain linked as proof.

Every normal detail fills 1920×830 (76.85% of the 1080p frame). Split details use actual regions of the same saved screenshot, with their geometry recorded. Editorial opening/end/limit cards are plain text, not product UI. The Layer 1 Aha uses a recorded unnamed-image accessibility-tree excerpt plus real saved image/caption probes; the proposed captions were not applied by that quality-probe artifact, and no real screen reader is claimed.

The camera starts 2.5% closer, eases to the exact reviewed crop in 1 second using cubic-bezier(0.77,0,0.175,1), then stays still. Every UI detail holds for at least 4 seconds, leaving at least 3 seconds after the move. The 3 second title and the Aha excerpt are static. No flashing effects. Static source holds are intentional, not lost video frames.

Requirements: macOS `say`/Samantha, Python with Pillow, ffmpeg/ffprobe with libx264. Free local narration remains Samantha at 165 words/minute, with no masking music. Captions remain 43px white on opaque black (21:1). No browser, AI model or network call is made by the renderer.

```sh
uptime # wait when 1-minute load >8
nice -n 15 python3 scripts/s9/render.py --out /absolute/private/fresh-directory --prepare-only
# Inspect every preview-*.jpg and the total durations, then encode:
nice -n 15 python3 scripts/s9/render.py --out /absolute/private/fresh-directory
```

Use `--scene <id>` for a local encode check; a subsequent whole render restores the complete manifest. Cache keys bind scene data, voice/rate and renderer source; an empty directory is recommended for a delivery revision. `--prepare-only` writes full-size previews before encoding, so framing errors can be caught before the expensive scans.

Outputs: 1920×1080/30fps H.264+AAC MP4, WebVTT, text transcripts and source-timed chapter maps. Only the small main 720p review copy and sub-90-second 1080p track cuts go into Git. The 1080p main master stays under `/Users/vasu/Desktop/lift-ops/final/`.

Each final encode receives its own 2fps-plus-scene-change OCR/private-value/metadata scan, at most two OCR workers, sequentially. Keep raw reports and explicit assessments: the generic strings regex can match compressed bytes, and the freeze detector correctly finds deliberate still holds. Do not silently suppress raw flags or call them zero. Any documented synthetic fixture address must be reviewed exactly, never by allowing arbitrary emails.
