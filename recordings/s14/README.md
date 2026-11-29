# S14 · Live browser demo proof

All times below are UTC on 2026-11-29. The clips are continuous recordings of fresh Playwright contexts on the actual local build. No account browser, injected status text, or forced variant response was used in the Cloud recordings.

| Claim | Evidence | Timestamp / look for |
| --- | --- | --- |
| Original fixture, before consent | [Original screenshot](01-original.png) | 09:48:17; deliberate unlabelled fields and the unmodified shop |
| Real Cloud flag switches the runtime | [Continuous walkthrough](live-demo.webm), [control](02-cloud-control.png), [treatment](03-cloud-treatment.png), [actual API responses](live-evaluations.json) | Clip about 00:03 control → 00:05 treatment; API 09:48:18.893 → 09:48:21.004; no route mocking |
| L3 requires consent and a returned calm flag | [Consent](04-calm-consent.png), [calm](05-calm.png) | 09:48:23–24; coarse manual demo trait; existing L3 response module |
| Undo restores original | [Undo](06-undo.png), [walkthrough](live-demo.webm) | 09:48:25 / clip about 00:10; Cloud returns control and calm disabled |
| Responsive judge panel | [Mobile](07-mobile.png), [e2e output](e2e.log.txt) | 390px layout; desktop and mobile panel axe checks |
| Fresh clone, no dependencies or credentials, one command | [Offline screenshot](08-fresh-clone-offline.png), [clean-clone result](clean-clone.json) | 09:50:05; `npm run demo`; LOCAL / OFFLINE provider; 0 remote browser requests; source commit recorded |
| Exact-page build-time audio and treatment gate | [Before tree](../../demo/live/audio/before.txt), [after tree](../../demo/live/audio/after.txt), [gate](../../demo/live/audio/evidence.json) | 09:43:32; original 3 axe violation rules → treatment 0; tree hashes and source hash included |
| Actual live readout, audio decode/playback and keyboard checkout | [Interaction recording](keyboard-and-audio.webm), [readout](09-cloud-readout.png), [audio](10-audio-playback.png), [confirmation](11-keyboard-confirmation.png), [interaction result](interaction.json) | 09:55:27. Real Cloud. Keyboard from the first form field through confirmation; the initial field is focused programmatically. Both audio controls advance playback. |
| Judge panel has zero axe violations | [Panel axe result](panel-axe.json), [e2e output](e2e.log.txt) | 09:48:25; 0 violations in `#judge-panel`; 5 e2e tests pass, including fail-open and keyboard checkout |
| Cold first paint under 10 s on Fast 3G | [Paint measurement](cold-paint.json) | 09:48:17; 1,232ms FCP; 1.6Mbps down, 750Kbps up, 562.5ms latency, cache disabled, fresh browser context |
| Complete built artifact secret scan | [Bundle scan output](bundle-secret-scan.json) | 0 findings across 23 files; server prefix, `Api-Key`, token patterns and 12 local private credential values checked |
| Kept media scanned before commit | [Media scan](media-secret-scan.json) | OCR at approximately 2fps plus scene changes, screenshots, strings and exact local credential values; reviewed random binary matches are disclosed |

Commands: `npm run demo:build`, `npm run demo:audio`, `npm run demo:scan`, `npm run test:demo`, `npm run typecheck`. Chromium and espeak-ng are used by the build-time gate/audio job. Local `npm run demo` uses committed narration and needs neither.

Limits: this is a SIMULATED fixture demonstration, not disabled-user research or a compliance claim. The exposure readout reports a dedicated SIMULATED demo event and its flush status; a completed flush is not proof of warehouse ingestion. The local offline provider is never enabled on Pages. L3 is a consented manual trigger here. Local Fast 3G emulation is not a public-host performance measurement.

Expected public URL after main's deployment: **https://vasubansal7576.github.io/lift/demo/**. Nothing in this stream deploys a PR branch. After merge, run `npm run demo:verify-live`, then check Cloud assignment, audio and Undo in a fresh browser tab. Repeat the public link check within 24 hours of submission.
