# Lift, narrated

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

Music: “Digital Lemonade” by Kevin MacLeod, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited. Full notices and original evidence: [credits](CREDITS.md), [preserved v2 evidence](evidence/v2/film-ledger.json). Kokoro-82M is Apache 2.0; Kokoro ONNX and SpeechMOS are MIT. [SpeechMOS](https://github.com/tarepan/SpeechMOS/tree/v1.2.0) reimplements the [UTMOS22 naturalness predictor](https://github.com/sarulab-speech/UTMOS22). Caption placement was informed by the local HyperFrames caption-clip-wipe registry component, adapted to plain sentence case and local assets.
