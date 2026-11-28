# Accessibility-gated evolution (L2, Tracks 1 + 2)

The evolutionary runner extends the existing orchestrator's Flag, Traffic, Analyst, Approval and Rollout agents. The original `npm run orch` commands remain available. The new runner accepts a prompt and all search settings in one JSON file.

```bash
npm run eval:evolution -- --config orchestrator/config/evolution.json \
  --targets orchestrator/config/checkout-targets.json \
  --screenshots /tmp/lift-evolution-shots
```

The supplied config is **dry-run**. Set `apply: true` to create real Flagsmith resources and collect browser-measured **SIMULATED** events. Set `allowRemote: true` for controlled Cloud use. Credentials are read from `~/.config/lift/lift.env` on each CLI invocation; they never belong in the config. Cloud credentials take precedence. `--selfhost` explicitly selects the shared private `LIFT_SELFHOST_FLAGSMITH_*` credentials. If normal credentials are absent, the evaluation CLI selects self-hosted credentials automatically. Never stop the shared stack.

The child CLI writes one JSON score object to stdout and progress to stderr. npm adds its usual command preamble; `npm run --silent eval:evolution -- ...` produces a clean JSON stream. A dry-run has `score: null`, since no statistical lift was measured. It stops after generation 1: inventing parents without results would be misleading.

## What is actually evolved

1. Observe the original served page and the configured task, without collecting field values, cookies or page HTML for the model.
2. Ask the configured Gemini model for a population of declarative PatchSpecs in small batches. The model, prompt, temperature, population, call budget, bounded repair budget and cache directory are tunable. Valid and invalid/provider-rejected responses are cached by model, prompt, schema and generation settings. Cached invalid responses do not cause blind retries. One locally diagnosed repair can be requested; HTTP/quota errors are never retried that way. After 429 the model is blocked for the invocation, and explicitly labelled fallback applies.
3. Validate JSON and the runtime's operation/CSS allowlists. The compiler may reduce an outline offset to keep the existing runtime's total outline expansion at most 4px; the candidate title discloses this adjustment. It does not execute model scripts or weaken the runtime. Unsupported output becomes a labelled template fallback, or stops the run when `templateFallback: false`.
4. Apply every candidate in a fresh browser context on the real served page. Measure axe on navigation and on the opened task, keyboard task completion, tab-order heuristics, contrast through axe and measured solid/composited text colours, and target dimensions. Compare violations by rule **and target**, not just the total. A new failure cannot be hidden by removing a different failure. Re-check against the current champion's page, not the original page, in later generations. Failed applications are killed by the runtime backstop. Killed specs are never passed to the Flag agent.
5. Create a **new multivariate flag and Experiment per generation**. Variants are created before start and remain unchanged while running. Completed experiments cannot restart. Pause between generations; preserve experiment history.
6. Run the pre-registered identity cohort. The Node SDK evaluates locally when a server key exists and batches events. The served site's browser SDK still makes its own evaluation requests, which are counted. Runtime markers must match the assigned arm; mismatches abort rather than emit conversion events.
7. Read Flagsmith `/results`: per-arm `n`, conversions, `chance_to_win`, `lift`, `ci_low`, `ci_high`. Baseline control has counts but Flagsmith may omit its inference; this is expected. All expected arms must meet the configured sample/conversion floors. A results deadline never relaxes the floor. No local Bayesian stand-in or axe score selects the champion.
8. Rank the surviving measured arms, exclude CI-proven negative losers, and crossover the top two actual parent operation sets. When only one challenger survives, the measured protected control may be the second parent without inventing baseline inference. Mutation is seeded. A non-mutated child inherits its parent/crossover result; it is labelled `inherited`. Remove duplicate offspring. Inconclusive/unselected arms are not described as proven harmful. Promote a new champion only at the chance threshold **and** a positive reported lower CI bound and minimum lift. Otherwise retain the current control.
9. Stop at the generation budget, a configured streak of no demonstrated improvement after `minGenerations`, all variants killed, or incomplete results. Insufficient data never causes invented breeding.
10. Propose the retained champion for **human approval**, even if a later generation was inconclusive. The UI provides an approval review link. Rollout requires `npm run orch -- --approve ID --allow-remote` (or `--selfhost`) and typing `APPROVE ID` at a TTY. The link explains the terminal action; it does **not** provide authenticated phone rollout or bypass the TTY. A recording harness sets `LIFT_RECORDING_STANDIN=1` so the program discloses the stand-in before the prompt. Approval re-fetches actual results. Rollout completes the experiment and verifies environment-default 100/0 allocations through the API. Read-only `--results` derives the rolled-out arm from the actual allocation, separately from the statistical leader.

Flagsmith's multivariate `chance_to_win` fields are presented as reported. They should not be reinterpreted as a joint probability that sums to 1 across arms. These are simulation/search results, not proof of real customer lift or accessibility compliance.

## Targets and measured personas

`--targets` is a JSON array of `{url, task}` records. A task supplies `entry` click selectors, `fields` (`selector`, test `value`, optional `check`), `submit`, and a visible `success` selector. These are an adapter for the task, not scoring branches. The shipped checkout file is an example adapter. Other tasks use their own contracts. There are no hostname-, fixture- or arm-name outcome branches in the new task runner. Remote traffic requires an already integrated Lift/Flagsmith site with the runtime marker; an arbitrary uninstrumented external URL can be gated but cannot honestly supply experiment traffic.

| Persona              | Measured capability                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------ |
| Mouse                | Entry actions, field completion, actual submit and visible success                         |
| Keyboard             | Real Tab, typing, Space/Enter; must reach and activate the submit with visible focus       |
| Screen-reader proxy  | Browser accessibility-tree roles/names for actions and fields, then actual task completion |
| Low vision           | Actual 200% zoom, axe contrast, viewport overflow, then task completion                    |
| Motor/tremor proxy   | Seeded pointer offset on the actual submit hit target; success must become visible         |
| Cognitive-load proxy | Measured visible field/word burden under configured limits, then actual task completion    |

After a persona succeeds, every arm shares exactly the same seeded keep probability. A renamed arm does not gain a success rate. Screen-reader, motor and cognitive personas are bounded browser proxies, not human disabled-tester validation. Motor simulation currently perturbs submit, not every pointer action. Contrast and target heuristics cover the served states tested, not every possible interaction state. The runtime's conservative CSS operations support spacing, typography, wording, labels and semantic form controls; arbitrary layout/script rewrites remain forbidden.

## Checkpoints and reproducibility

State and per-identity traffic checkpoints are written under `LIFT_ORCH_STATE_DIR` (default `orchestrator/data/evolution/target-N`). `--resume /absolute/run-state.json` re-reads actual Flagsmith results. It rejects changes to the pre-registered cohort, persona mix, gate and selection/search controls; concurrency can be reduced. If traffic was interrupted, only unfinished identities receive browser attempts. Previously observed occurrence events may be replayed after checking the assignment; Flagsmith occurrence metrics count converted identities, so delivery recovery does not invent new attempts or conversions. The checkpoint records the original measured outcome, not a new simulated success draw.

```bash
nice -n 15 npm run --silent eval:evolution -- --config config.json \
  --targets targets.json --resume /absolute/run-state.json
```

New runs use `rngMode: "seed-generation-v1"`: persona/dropout draws depend on the seed and generation, independently of the run nonce. Flagsmith owns sticky arm allocation. Legacy saved runs without an RNG mode resume in `run-id-v0` to preserve their original cohort draws.

On this shared Mac use concurrency 1 (2 max), one recording job, and obey the load limits in the ops brief. Cached responses normally live under `~/Desktop/lift-ops/llm-cache/s3`; choose another `cacheDir` on another machine. Source/model/schema/prompt changes intentionally invalidate cache entries. Invalid drafts stay cached as evidence; no secrets are sent in the prompt or cached.

Metrics include best-arm lift against its reported reference experiment's control, accepted champion lift, gate kill rate, generation count/stop reason, actual LLM calls/cache hits and counted Flagsmith HTTP requests. A resumed invocation labels its request count scope. Counts cover the orchestrator and served browser SDK, not independent manual dashboard browsing. Wall-clock is measured; time saved is compared with an explicitly **estimated**, itemised manual baseline (55 minutes/generation plus 10 minutes/candidate). No human manual run has been timed.

## Verification

```bash
nice -n 15 npm run typecheck
nice -n 15 npm run test:unit -- --maxWorkers=2
LIFT_PORT=4163 GEMINI_API_KEY= GROQ_API_KEY= LIFT_LLM_API_KEY= \
  nice -n 15 npx playwright test -c playwright.orchestrator.config.ts --workers=1
```

Browser tests use an independent contact form, exercise all six personas, move a real keyboard barrier between renamed arms, and reject a runtime-valid semantic regression. The legacy axe gate is covered too. A deliberately hostile gate self-test is separately labelled; it never becomes eligible for traffic even if a detector misses it.

Provider reference: [Gemini generateContent API](https://ai.google.dev/api/generate-content), [structured output](https://ai.google.dev/gemini-api/docs/structured-output). The provider schema constrains output shape; local validation and the served-page gate remain authoritative.
