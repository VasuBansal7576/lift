# Real visitors in the demo shop

The live demo offers a separate, optional Flagsmith experiment on keyboard checkout completion. The comparison buttons still send only labelled simulated events. Clicking them ends real experiment participation for that tab.

A visitor must consent before any experiment identity or event is sent. Lift creates a fresh random session identifier, evaluates `lift_live_keyboard_checkout` as a transient identity, and records the native `$flag_exposure` when the returned experiment variant is displayed. A successful checkout records `lift_live_keyboard_checkout_completed` once if the visitor used keyboard activation and no pointer inside the shop after enrollment. The shop supplies fixed sample values. Form values, typed keys, pointer coordinates and disability traits are never included in events. Flagsmith receives normal connection metadata, including the visitor's IP address.

Automated browsers do not enroll. This is a practical exclusion, not bot-proof authentication: someone can spoof a client, clear storage or open another tab. Counts describe consenting demo sessions, not verified people or disabled-user research. A participant may already have explored the shop outside this tab. Treat the results as a small self-selected pilot.

The page separates submitted events from confirmed aggregate counts. Delivery acknowledges a request, not warehouse ingestion. Failed or uncertain delivery is never displayed as a confirmed conversion. One exposure marker is stored in sessionStorage before sending to avoid duplicate retries and reload enrollment; a failed request can therefore undercount. Stop aborts pending requests and prevents future attribution. Submitted anonymous events cannot be recalled through the page.

## Read the counts

Run `node scripts/live/real-results.mjs` with the local Flagsmith credentials available, then rebuild the Pages artifact. This exports only the expected metric's aggregate counts to `demo/live/real-results.json`. The browser reads that static file without an Admin key. Judge mode shows the native result timestamp and export time. Its refresh button rereads the published snapshot; it does not promise a live warehouse counter. An operator must export and publish a new snapshot to update global counts.

Missing results are unavailable, not zero. The page says “Not enough data” until each arm has at least 50 exposures and five conversions and Flagsmith supplies inference. It then shows native win probability and the lift interval. It never rolls out a winner automatically. A small demo experiment cannot establish real-store conversion lift, compliance or population-level accessibility outcomes.

## Prepare the experiment

`npx tsx scripts/live/real-bootstrap.ts` creates or verifies only the dedicated flag, metric and draft experiment. It does not send events. Run the build and a fresh treatment axe gate before using `--start-after-gate --gate PATH`. The bootstrap verifies the gate's source digest and age. Starting an experiment does not publish the page. Merge and deployment are separate operator actions.

Before publishing, run the demo browser checks and `npm run demo:scan`. Automated proofs use mocked evaluation and event endpoints and never populate the real cohort. Public URL verification must happen after the updated page has been published.
