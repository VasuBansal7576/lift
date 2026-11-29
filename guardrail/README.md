# Lift Guardrail

SIMULATED constrained Panel agents measure task completion for every existing multivariate option and its implicit control. No real experiment events or conversions are sent. No scan creates identities, traits, overrides, or flags. Works with the self-hosted and Cloud Admin APIs; the demo uses only the shared self-hosted stack.

```sh
npm run guardrail -- --selfhost --project 1 --flag checkout_redesign \
  --url http://127.0.0.1:4360 --task 'Complete checkout' \
  --success-text 'Order confirmed' --allow-local-mutations --out guardrail/output --dashboard
npm run dashboard -- --port 4361
# Open /guardrail.html, or the Guardrail section of the existing dashboard.
```

An independent success predicate is required: `--success-text`, `--success-url`, or `--success-ax` (optional `--success-role`). The task is read-only by default. `--allow-local-mutations` is only accepted for loopback demos; never use real checkout data. JSON tunables: `--config guardrail/config.json`, and `--panel-config FILE` for planner/step budgets.

## Installation and forcing contract

Uses `panel/index.ts`, exporting `runPanel`. You can select a trusted alternate runtime with `--panel-module /trusted/absolute/path/panel/index.ts`. The runtime never falls back to a test double; unit tests inject `RunPanel` explicitly.

The CLI records `panelRevision` as the runtime checkout's Git head plus a SHA-256 digest of its source/config files (including uncommitted changes). Every sample scope includes this revision alongside the Flagsmith snapshot. A source policy correction starts a new cohort even when Panel config JSON is unchanged.

Direct `scan()` integrations must supply their runtime revision; never pool earlier cognitive cohorts with a corrected runtime. Historical proof reports retain their original measured revision.

Remote evaluation adapter: the target must actually make Flagsmith browser `flags/` or `identities/` requests with the configured environment key under `--evaluation-url` (default API_URL). The adapter obtains the environment flags through a GET, then intercepts **only** those exact API paths and environment key, substituting one selected feature's scalar value. Identity requests never leave the recording context.

With a configured server key, transient identity POSTs are evaluated by the local Flagsmith SDK using a fresh GET environment document; all non-target feature values come from that evaluation. Identity GETs relying on persisted traits are refused rather than silently dropping that state. The document and server key stay in memory; neither is written to a temporary file or sent to the browser.

No identity or trait writes, analytics or experiment events are sent. Each fresh persona context must observe an intercepted request, or its result is an infrastructure error. Panel contexts block service workers. Server-rendered or local-SDK pages need a custom `pageFactory`; no generic URL override is claimed for them. The target's evaluation endpoint must be passed explicitly if it differs from configured Flagsmith.

The implicit control is `$control`; variant IDs/keys come from Flagsmith, not a demo map. With one active native experiment (or `--experiment ID`), its actual control value, enabled state and allocation weights are used; the environment default may differ. That experiment context is included in the stale-state fingerprint. Multiple active experiments require explicit selection.

A disabled control remains disabled during measurement and when served by an override; explicit candidates are activated only inside the simulated recording context. Axe runs against each rendered variant, and its rule IDs and snapshot/value hashes are saved.

Increasing an explicit candidate weight or serving it to a segment requires fresh passing gate evidence in the hash-bound proposal; the implicit control remains the original fail-open page. A passing axe gate does not establish task accessibility.

The Panel task and seeds are identical across variants, with isolated contexts and sequential browsers. `allow-local-mutations` does not make the scan write Flagsmith. It only allows the local target's task interactions.

## Discovery and Cloud

Tokens load from `~/.config/lift/lift.env` (or process env); never pass tokens as CLI args. Default prefix is `FLAGSMITH_`; `--selfhost` selects `LIFT_SELFHOST_FLAGSMITH_`. `--admin-url`, `--evaluation-url`, `--environment`, `--project` override nonsecret scope. Cloud should use a read-only Admin token for read-only checks.

Remote applies additionally require `--allow-remote`; production-named environments also require `--confirm-prod`. These flags never bypass typed approval.

```sh
npm run guardrail -- --list --organisation 1 --project 1
npm run guardrail -- --selfhost --list --project 1
```

Discovery paginates existing project flags and environment experiments. Admin snapshot refuses environment/project mismatches. A missing or forbidden Experiments API is recorded explicitly on a scan (flags can still be tested); listing experiments directly reports failure. Flagsmith feature versioning uses the experimental `__future__` update API; unsupported versions fail with no automatic legacy write fallback.

Read-only behavior has been exercised on both self-hosted and Cloud; see the [evidence index](../docs/evidence/README.md#experiment-guardrails) for the exact scope.

## Breaches, per-need winners, and approval

Completion below `completionThreshold` or an absolute drop versus control above `maxDrop` raises GUARDRAIL BREACH after `minBreachSamples` measured attempts. Infrastructure errors and unfinished search budgets never count as access failures.

New Panel `exploration.status=budget` is censored/unknown; it cannot trigger a breach or a winner. `unreachable` means the observed constrained graph was exhausted, not a universal claim that no human can complete the task. Legacy budget/heuristic exhaustion is also treated as unknown.

The generated alternatives are a global hold (explicit variant weight 0; residual share returns to implicit control), or a feature-specific segment override for the best observed threshold-passing variant. Best-observed safety fallback is clearly distinguished from a statistically established winner. If none passes, investigate rather than invent an accessible fallback.

`lift_need` trait mappings: blind → `screen_reader`; keyboard → `keyboard`; tremor → `motor`; low-vision → `low_vision`; cognitive → `cognitive`. These are coarse, user-stated access preferences, never an authorisation boundary. Apps must identify visitors with the trait (prefer transient traits/local evaluation); the integration doesn't infer diagnoses.

Existing identity overrides take precedence; overlapping segment overrides are ordered. A segment proposal appends its dedicated override at a free nonnegative priority, verifies that intermediate state, then places it first through the official priority-only endpoint, shifting existing priorities by one and preserving their values.

This supports experiment-managed segments, which the future API protects against direct value updates. This priority change is part of the approved action. Review existing routing rules before approval.

Each need gets a Beta(1,1) prior, `Beta(1+completed,1+failed)` posterior, equal-tail `credibleMass` intervals, sample sizes, infrastructure error counts and seeded Monte Carlo P(best). The overall card averages each need’s posterior draws with equal weights, so 20 motor rollouts do not outweigh one deterministic persona attempt.

Its displayed completed/measured total is the raw count; its point rate and posterior interval are equal-need averages.

The repeated-trial rates contract is consumed when present: use measured samples instead of scalar representative `completion`, deduplicate overlapping batches by `sampleId`, exclude infrastructure/search-unknown outcomes, bind target+flag+variant+revision in `sampleScope`, and refuse to pool changed policies/scopes. Incomplete cohorts remain ineligible for breaches/winners.

Motor Wilson 95% sampling intervals and unique sample counts are shown separately from Bayesian credible intervals.

A winner requires all variants to meet `minWinnerSamples`, zero infrastructure errors, and `winnerProbability`. Otherwise: **Not enough data**. These are local Bayesian estimates for SIMULATED tasks, never Flagsmith's experiment win probabilities or evidence of real user conversion uplift.

Repeated deterministic persona runs are deduplicated to one feasibility observation per policy/revision; changed outcomes mark the cohort incomplete. Only explicit seeded motor samples increase the sample count. No simulation seed creates an independent human observation.

```sh
# Optional Thompson allocation: produces a proposal only; no scheduler or auto-writes.
npm run guardrail -- --selfhost --report guardrail/output/report.json --thompson --experiment ID
# Review the complete proposal file; its id binds scope, old flag state, action, and expiry.
npm run guardrail -- --selfhost --apply guardrail/output/proposal-HASH.json --approve HASH
# Interactive terminal only: type APPROVE HASH exactly.
```

Thompson sampling posterior winner draws estimate target traffic shares. A convex step preserves 100% and bounds each move by `maxStepPoints` (default 10 percentage points). The implicit control is the unallocated share. When one active native experiment exists, allocation proposals bind its actual managed rollout, enrolment and audience; `--experiment ID` makes that target explicit.

Ambiguous managed overrides or multiple active experiments require selection rather than guessing. Native updates use the official experiment rollout endpoint; environment-default-only changes cannot bypass an active experiment audience. Holds and compensation use the same native target, and never retarget its audience or change its enrolment percentage.

Global reweighting uses the overall card; per-need winners use segment overrides. **Every write requires the TTY phrase**, including changes ≤10 points and holds. Changes >10 points are possible only when a larger explicit bound is in the reviewed proposal and approved. Non-TTY, wrong phrase, tampered/expired proposals, scope mismatches or stale snapshots refuse.

The current state is re-read after approval; this is optimistic validation, not an atomic compare-and-swap—avoid concurrent flag administration during apply.

The approval authorizes one concrete action plus its feature note and audit entries. A segment action creates a dedicated feature-specific segment and its override; reweight never edits other segments. The feature description preserves the owner's text and appends a SIMULATED proposal marker; Flagsmith also creates its native audit entries. `audit.jsonl` records approval and each stage before/after writes.

Files are created mode 600. Failures record the stage and attempt compensation only when a fresh read proves the earlier changes still belong to this apply. The approved recovery policy removes its created override/unused segment, restores shifted priorities or owned allocations, restores its exact appended note, then verifies the previous effective state by another read. Native audit history remains.

Concurrent edits, edited/reused segments, unknown creation outcomes or failed recovery stop with an exact **state now / manual undo** summary, including conditional endpoints and prior values. Multi-request writes are not transactional and are never blindly retried. A successful apply also re-reads the published native state before reporting success. Rescan after each write because sibling proposals intentionally become stale.

No dashboard mutation endpoint exists.

## Eval

```sh
npm run eval:guardrail -- --config guardrail/config.json --targets guardrail/eval-targets.json
nice -n 15 npx vitest run tests/unit/guardrail.test.ts --maxWorkers=2
```

Eval is a single JSON score for decision calibration on supplied counts, not browser completion. Use `npm run guardrail` with held-out targets and the real Panel for browser evidence. No hostname-, selector-, or variant-name-specific scoring exists. The checkout demo contains deliberate ordinary DOM barriers, while all results come from Panel actions against the rendered page.

Official routing semantics: [Flagsmith segments](https://docs.flagsmith.com/flagsmith-concepts/segments). Identities override segments; first matching segment overrides the environment default. These semantics and deployment-specific versioning/permissions must be reviewed by the owner.
