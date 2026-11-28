# S8 polish evidence

These are final, secret-scanned captures. The full local ledger is
`/Users/vasu/Desktop/lift-ops/proofs/s8/PROOF.md`; screenshots and reports for the
unpublished Indian index remain outside Git.

| Capture | What it proves |
|---|---|
| [timeline-restored.png](timeline-restored.png) | Completed legacy run: role cards derive missing summaries from recorded generation data, visibly labelled `Checkpoint g3`. Retained event messages are unchanged. |
| [dashboard-grouped.png](dashboard-grouped.png) | Explicit lifecycle metadata separates nine active local flags from the collapsed test/archived/unclassified group. |
| [redundant-alt-receipt.png](redundant-alt-receipt.png) | Actual Nike India product-grid filter icon: duplicate `Multi-Color` alt cleared by the writer/runtime in a local browser. The receipt contains measured values and source screenshots; upstream unchanged. |
| [passport-dark-100.png](passport-dark-100.png) | Actual fresh extension popup at 320px, dark mode. |
| [l3-dark-200.png](l3-dark-200.png) | Actual L3 response banner, 320px viewport / 200% CSS zoom, dark mode. |
| [t3-site-reads-selfhosted-flag.mp4](t3-site-reads-selfhosted-flag.mp4) | Continuous CDP screencast of the local Flagsmith UI weight field, save, then treatment for the same visitor. |

The T3 recording begins after login. Weight typed at 0.459s; save clicked at
0.707s, acknowledged at 0.727s; same-identity treatment visible at 1.081s.
Frames retain their source timestamp intervals. No jump cuts or injected success
text. Real conversions are not claimed. The demo's before/after axe gate passed
before recording; no purchase was submitted. `checkout_a11y` was restored to 0%
afterward, and the existing edge demo allocation was restored to its original 50%.

Local cleanup actually deleted only stale test IDs 2 and 34, each backed by Lift's
old creation logs and its current matching ID/name plus `[lift:test]` marker.
The remaining stale flag had no matching creation ledger and stayed. Existing
strict S2 provenance descriptions stayed unchanged; unclassified flags are collapsed.
There was no Flagsmith Cloud mutation, public deployment, or index publication.

The exact normalized same-control duplicate rule is conservative: unique alt
text and image-only controls stay. Public proof concerns the filter icon, not
all product photos. The visual pass used Chromium at 320px and 200% CSS zoom;
physical-device behavior and actual browser zoom were not tested.

Validation: `npm run typecheck`; `npm test -- --maxWorkers=2` (731 passed,
10 skipped); full `LIFT_ORCH_TRAFFIC_CONCURRENCY=1 npx playwright test --workers=1`
passed: **170 passed / 14 existing skips**. The live local orchestrator test correctly ended KEEP_COLLECTING when no win probability arrived. The first full E2E pass correctly
refused a self-host test that inherited Cloud configuration; that test now selects
`--selfhost` consistently for run, approval, and cleanup.

The shared declarative `setAttribute`/`alt` allowlist is unchanged; the existing
operation now has a same-control evidence guard at application and mutation time.
Its implementation remains inside the runtime's existing shared module manifest.
The writer, runtime, and regression test use that same shipped path.

Headline review correction: the replacement timeline capture uses S3’s accepted
`approved-state.json`, rather than its preserved `approved-state-original.json`.
The original file held approval-segment timing and a metric-loader placeholder.
The accepted completed experiment1739 has metric580, 40.5min wall time, a425min
itemised estimate, and384.5min estimated difference. The UI explicitly labels saved
and wall time; a source-digested fixture and browser regression lock these values
and the completed winner’s selection even though the last generation is1748.
The follow-up passes typecheck and all three S8 browser tests.
