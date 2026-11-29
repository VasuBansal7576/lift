# Credits and licences

**Music:** “Digital Lemonade” — Kevin MacLeod (incompetech.com). Creative Commons Attribution4.0 International, https://creativecommons.org/licenses/by/4.0/. Track: https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700010 . Download: https://incompetech.com/music/royalty-free/mp3-royaltyfree/Digital%20Lemonade.mp3 . Edited, filtered, ducked and faded for this film. Credit appears on every end card and in the repository README. Current primary catalogue record is saved under `evidence/v2/music-track.json`. 120BPM confirmed by local beat detection.

**Sound design:** original Lift synthesized thud, released with Lift’s MIT source. Its WAV is included; no third-party SFX are sampled.

**Typography:** Space Grotesk — Florian Karsten, SIL Open Font License1.1. Original font and licence stored in `assets/fonts/`. Source: https://github.com/google/fonts/tree/main/ofl/spacegrotesk .

**Animation runtime:** GSAP3.15.0, standard licence, https://gsap.com/community/standard-license/ . Local runtime includes its licence notice. HyperFrames0.9.106 renders the local HTML. The caption registry pattern was consulted and adapted to plain local typography.

**Product captures:** genuine Lift and Flagsmith recordings, with original source and crop offsets in `evidence/v2/asset-ledger.json` and `evidence/v2/v2-crops.json`. Lift is MIT. Flagsmith UI is shown for demonstration, with no implied endorsement. No synthetic product screenshots.

**Statistics:** © WebAIM, The WebAIM Million2026, https://webaim.org/projects/million/ . WHO fact sheet and legal primary sources are linked in `evidence/claims.json`.

V3 narrator and evaluation: Kokoro-82M, Apache 2.0, run locally through Kokoro ONNX (MIT). The selected voice is af_heart. [Kokoro model](https://huggingface.co/hexgrad/Kokoro-82M), [ONNX runtime wrapper](https://github.com/thewh1teagle/kokoro-onnx). Auditions use the six named stock voices; no voice cloning or account is involved.

Naturalness prediction: [SpeechMOS v1.2.0](https://github.com/tarepan/SpeechMOS/tree/v1.2.0), MIT; UTMOS22 strong derived weights, MIT. [UTMOS22](https://github.com/sarulab-speech/UTMOS22). Intelligibility: Whisper small.en through faster-whisper, MIT. Scores are automatic estimates, not human listening scores.

V3 room tone is a deterministic synthesized noise floor, not a recording of a person or room. Original signal code is MIT. No fabricated breaths are added.
