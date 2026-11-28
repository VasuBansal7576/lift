# Passport review revision: measured off → on → off

Preferred evidence for Passport presentation. The initial single after-shots are historical; this recording shows the real saved preferences changing the same live page and restoring it, without reloads.

[Continuous off/on/off recording](passport-off-on-off.webm) · [All computed measurements](measurements.json)

| Site | Measured ON effect | OFF → ON → OFF (UTC) | Screenshots |
| --- | --- | --- | --- |
| books | Text 14→17.5px; all 1 sampled body paragraphs ≥1.25×; 4 rendered targets min 55.4×44.0px; focus 3px / 21:1 | 2026-11-28T19:43:41.169Z → 2026-11-28T19:43:44.845Z → 2026-11-28T19:43:50.407Z | [Off](books-off.png) · [On](books-on.png) · [Restored](books-restored.png) |
| python | Text 15→18.75px; all 7 sampled body paragraphs ≥1.25×; 148 rendered targets min 44.0×44.0px; focus 3px / 21:1 | 2026-11-28T19:43:56.187Z → 2026-11-28T19:44:00.171Z → 2026-11-28T19:44:05.749Z | [Off](python-off.png) · [On](python-on.png) · [Restored](python-restored.png) |
| w3c | Text 16→20px; all 13 sampled body paragraphs ≥1.25×; 48 rendered targets min 44.0×44.0px; focus 3px / 21:1 | 2026-11-28T19:44:10.835Z → 2026-11-28T19:44:14.625Z → 2026-11-28T19:44:20.174Z | [Off](w3c-off.png) · [On](w3c-on.png) · [Restored](w3c-restored.png) |

All three pages measure line-height ≥1.5×, paragraph spacing ≥2em, letter spacing ≥0.12em and word spacing ≥0.16em. Page scroll width is **1280px / 1280px viewport** throughout. The two-colour focus indicator has a measured 21:1 contrast between its black/white ring components. These measurements are not a compliance claim.

The on-screen **Lift diagnostics** panel is recording instrumentation: every number is read from the current computed styles, bounding boxes or browser animation/media APIs. No precomputed values are substituted. This is one continuous fresh-profile recording with no cuts. No real forms are submitted; no page text or preferences are sent to a provider.

The public pages had no autoplay media; the panel explicitly shows absent media as zero total. Actual WAAPI animation and autoplay MediaStream pause/restore are verified separately with real browser APIs, not mocks. Arbitrary JavaScript/canvas motion and application timers require site cooperation. Closed shadow roots/cross-origin frames remain outside scope. Refresh after replacement SPA content or viewport changes to recompute presentation baselines.

## Regression evidence

- [Saved Python DOM + author CSS](../../../tests/fixtures/s5-passport/python.html.gz), [source URL/time/hash](../../../tests/fixtures/s5-passport/python.json).
- [Saved W3C DOM + author CSS](../../../tests/fixtures/s5-passport/w3c.html.gz), [source URL/time/hash](../../../tests/fixtures/s5-passport/w3c.json).
- Snapshots are losslessly gzip-encoded, preserving original author whitespace/styles. Hashes are asserted on decompressed HTML. All external replay requests are blocked; original scripts/frames/event attributes are removed. No fixture-specific repair branches or rewritten author styles.
- [Snapshot tests](../../../tests/unit/s5/preferences-snapshots.test.ts) assert font ratio, all four spacing values, target minima, measured focus contrast, no horizontal overflow, and restoration. The original implementation fails on both snapshots (W3C 20.25px→20px; Python spacing stays zero). Red output is retained locally at `/Users/vasu/Desktop/lift-ops/proofs/s5/preferences-red.txt`.
- [Adversarial browser tests](../../../tests/unit/s5/presentation.test.ts) cover px + inline-important CSS, open shadow roots, preserved style priorities, and actual animation/MediaStream pause and restoration.

After integrating current main while preserving S6 click-handler evidence/repairs in the shared modules: **701 tests passed, 10 skipped, 82 files**. Typecheck and packaged extension build passed. All proof media is SHA256-bound and scanned at 2 fps with OCR and strings: [secret scan](secret-scan.json).

Reproduce: `nice -n 15 npm run passport:build`, then `nice -n 15 npx tsx scripts/s5/preferences-proof.ts`. Test: `nice -n 15 npx vitest run tests/unit/s5/preferences-snapshots.test.ts tests/unit/s5/presentation.test.ts --maxWorkers=2`. Metrics live in `passport/presentation.ts`: text scale 1.25, spacing floors 1.5 / 2 / 0.12 / 0.16, target floor 44, focus width 3.
