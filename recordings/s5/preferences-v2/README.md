# Passport review revision: measured off → on → off

| Claim | File | Timestamp / what to look at |
| --- | --- | --- |
| Live Books text 14→17.5px, spacing 1.5/2/0.12/0.16, targets ≥44, focus 3px/21:1, restores | [passport-off-on-off.webm](passport-off-on-off.webm); books-off.png, books-on.png, books-restored.png | OFF 19:36:39.872Z; ON 19:36:43.610Z; RESTORED 19:36:49.170Z |
| Live Python text 15→18.75px; all 7 sampled body paragraphs min 1.25×; 148 target minima 44×44; no horizontal overflow | [passport-off-on-off.webm](passport-off-on-off.webm); python-off.png, python-on.png, python-restored.png | OFF 19:36:55.131Z; ON 19:36:59.152Z; RESTORED 19:37:04.716Z |
| Live W3C text 16→20px; all 13 sampled body paragraphs min 1.25×; 48 target minima 44×44; no horizontal overflow | [passport-off-on-off.webm](passport-off-on-off.webm); w3c-off.png, w3c-on.png, w3c-restored.png | OFF 19:37:09.836Z; ON 19:37:13.633Z; RESTORED 19:37:19.187Z |
| Actual computed values; no scripted fake measurements | measurements.json | Each phase has its capture UTC timestamp, viewport/scroll width and measured size/spacing/focus/media counts. |
| Deterministic tests fail on old implementation and pass on fix | ../preferences-red.txt; ../preferences-tests.txt; tests/fixtures/s5-passport/ | Original W3C text shrank; Python letter/word spacing stayed zero. Real captured public DOM + author CSS; hashes asserted; no rewritten fixture styles. |
| Real WAAPI + autoplay MediaStream pause and restore; inline important and open shadow roots | ../preferences-adversarial.txt | 2 real-browser tests; synthetic media input, actual browser playback and animation APIs (not mocks). |
| No detected secrets in kept proof | secret-scan.json | SHA256-bound strings + OCR at 2 fps, no hits. |

Continuous recording: one fresh anonymous profile and one recording page; all three sites use off → on → off with a live **Lift diagnostics** panel. The panel is recording instrumentation, not site content. No jump cuts. Inline measurements do not send page content or needs anywhere. Public pages had no autoplay media; the panel says 0 total = absent. Motion is tested separately with actual local browser animation and media APIs; arbitrary JS/canvas timers still require site cooperation. Page width is 1280/1280 in all on phases. Earlier failed/development attempts remain outside git in `preferences-v2-attempt-1933/`.
