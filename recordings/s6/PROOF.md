# S6 evidence

Small, continuous recordings from fresh Playwright profiles. Local only; no public deployment.

| Claim | File | Timestamp / inspect |
|---|---|---|
| Real self-hosted Flagsmith control → easy read → original restored → local generated captions | [easy-read-captions.webm](easy-read-captions.webm) | 2026-11-28T19:21:30.276Z; whole ~10 s clip; flag returned to 0% |
| Generated English and explicit AI-error label | [edge-easy.png](edge-easy.png) | 35 → 16 words/sentence; approximate Flesch −29.31 → 72.51; meaning not certified |
| Local speech caption track + auto-generated label | [edge-captions.png](edge-captions.png) | whisper.cpp CPU, 32 reference words, 2 edits, WER 6.25% |
| Real W3C captionless video with locally injected generated captions | [public-captions.png](public-captions.png) | 2026-11-28T19:19Z; media time 00:13. Source: https://www.w3.org/2010/05/video/mediaevents.html; Sintel / Blender Foundation |
| AX-tree shopping fails before repair, works after, confirms checkout | [talk-to-buy.webm](talk-to-buy.webm), [confirmation](talk-confirmation.png) | 2026-11-28T19:21:02.693Z; whole ~10 s clip; commands typed into the shared speech/typed agent path |

686 unit tests passed / 10 skipped, 77 files; TypeScript passed. Nine reach integrity/runtime/Worker tests passed. OCR and strings scan: 54 frames/screenshots, 2 fps plus scene changes, one OCR process/thread, zero key/email/token findings.

Hindi is experimental and OFF by default: qwen2.5:3b samples changed meaning and were rejected, never rolled out. Exact source+translation review hashes are required before a Hindi gate passes. No Tamil/Bengali or verified physical microphone/audio proof. Tester network is a design only.

The 20-target Indian index ran locally (13 scans, 7 unranked due to robots/origin restrictions). Its rankings, per-site images, and recordings are deliberately excluded from Git and publication. Full local claim/file/timestamp ledger: `/Users/vasu/Desktop/lift-ops/proofs/s6/PROOF.md`.
