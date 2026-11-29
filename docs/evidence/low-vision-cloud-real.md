# Magnification, Cloud recovery and real visitor events

These checks cover simulated browser journeys, actual Flagsmith Cloud administration, and a real visitor experiment ready for publication. Automated proofs never populate the real visitor cohort. They do not establish compliance or disabled-user outcomes.

## Magnification

At 400% root zoom, a CSS blur also magnified its kernel. A visible Downloads link disappeared from OCR. Blurring the captured viewport instead preserves the configured radius in screen pixels. The runner also pans horizontally, scrolls before guessing at unrelated dark text, and excludes inert actions from checkpoint replay paths. Its planner still receives screenshot evidence, not DOM targets.

The independent prose-and-link control changed from budget-unknown to completion in two steps. The low-contrast control is unreachable in the perceived graph after five actions. Compare the [CSS blur recording](../../recordings/s18/ordinary-css-blur.webm) at 0:03 with the [screen-pixel blur recording](../../recordings/s18/ordinary-screen-blur.webm) at 0:03. The [low-contrast recording](../../recordings/s18/low-contrast.webm) and [trace](../../recordings/s18/low-contrast-trace.json) retain the measured failure. Videos show the magnified source page; PNG artifacts show the blurred perception used by OCR.

The four public tasks use the same heuristic planner, seed, budgets and contrast threshold before and after. Unknown rate fell from 2/4 to 1/4. These were sequential runs against live pages, so page and timing changes remain a limitation. Example's destination link is rendered client-side; its initial static HTML was an incomplete diagnostic.

| Page and task | Before | After |
| --- | --- | --- |
| Example: learn more about example domains | Unknown, 40 actions | Completed, 14 actions |
| Python: open Downloads | Unknown, 40 actions | Unknown, state budget reached |
| Wikipedia: open English | Completed, 2 actions | Completed, 2 actions |
| MDN: open CSS documentation | Completed, 3 actions | Completed, 5 actions |

The [comparison JSON](../../recordings/s18/public-comparison.json) links all eight screenshots. Python remains unknown, not a measured accessibility failure. The result applies to these four tasks, not arbitrary pages or a clinical model of low vision. The original heading-bearing contrast control still uses a short eight-action budget; its unknown outcome must not be confused with the isolated contrast control's exhausted graph.

Recheck with `npm run --silent eval:panel -- --config scripts/s18/panel-config.json --targets scripts/s18/public-targets.json --out /tmp/lift-panel-check`. The JSON config exposes the planner and bounded search budgets; shared magnification and contrast tunables remain in `panel/config.json`.

## Cloud compensation

The disposable flag `lift_guardrail_cloud_e2e` was scanned with a simulated keyboard agent. Both variants passed axe. The control completed; the pointer-only candidate did not. A hash-bound proposal routed `lift_need=keyboard` to the control. **APPROVE was an automated stand-in, not a human decision.** The unchanged production approval path still requires a typed phrase at a TTY.

The first two attempts applied and verified the native rule but refused compensation. Cloud's associated-features endpoint returns a relation with a `feature` field; its `id` is the relation ID. It also retains the owner association after the last override is removed. The first implementation rejected that association; the first correction read the wrong ID. Both attempts deleted their dedicated resources and verified their absence. Their complete [first](../../recordings/s18/cloud-attempt-1.jsonl) and [second](../../recordings/s18/cloud-attempt-2.jsonl) logs are retained.

The corrected recovery accepts only an owned, unchanged segment with an explicit global `has_overrides=false` readback and associations to its owning feature. Foreign associations or remaining overrides still prevent deletion. On the final run, compensation restored the description and effective routing, removed its segment, and verified the result at **14:17:43 UTC**. Dedicated flag and segment detail reads returned 404 at **14:17:50 UTC**. See the [complete flow](../../recordings/s18/cloud-final.jsonl), [apply audit](../../recordings/s18/cloud-audit.jsonl), and [raw API log screenshot](../../recordings/s18/cloud-readback.png). The screenshot displays actual recorded API results; it is not a Flagsmith dashboard capture. Native audit history remains after resource deletion.

## Real visitor experiment

Flagsmith Cloud experiment **3014** is running with a 50/50 rollout on `lift_live_keyboard_checkout`. Metric **2777** is bound to `lift_live_keyboard_checkout_completed`. The [native readback](../../recordings/s18/real-native.json) records the verified binding and rollout at **14:16:43 UTC**; the [readback screenshot](../../recordings/s18/real-native-readback.png) shows that actual response.

The optional page flow asks for consent, uses a transient random session identity, supplies sample checkout values, and records one native exposure. Only a completed checkout with trusted keyboard activation and no pointer use inside the shop emits the completion event. Comparison sessions, automated browsers and repeated exposures in the same tab are excluded. This is practical filtering, not bot-proof identification. All browser tests use mocked event endpoints; no fabricated real visitor events were sent.

The [real visitor guide](../real-visitor-experiment.md) explains consent, stopping, request bounds and the aggregate export. Judge mode reads a timestamped static aggregate snapshot. Missing warehouse results are unavailable, not zero; the page says “Not enough data.” Refresh rereads the published snapshot. An operator must export and republish fresh results to update the global counts. The browser contains no Admin key.

The revised page has not been deployed by this change. Real visitors and a public URL check require the operator's later merge and deployment. No real-world lift or winning variant is claimed.
