# Gated variant evolution

Give the runner a task and a JSON search configuration. It generates repair candidates, gates each one, tests eligible variants with Flagsmith and pauses for approval before rollout. The original `npm run orch` path remains available below.

```bash
npm run eval:evolution -- --config orchestrator/config/evolution.json \
  --targets orchestrator/config/checkout-targets.json \
  --screenshots /tmp/lift-evolution-shots
```

The supplied config is **dry-run**. Set `apply: true` to create real Flagsmith resources and collect browser-measured **SIMULATED** events. Set `allowRemote: true` for controlled Cloud use. Credentials are read from `~/.config/lift/lift.env` on each CLI invocation; they never belong in the config. Cloud credentials take precedence. `--selfhost` explicitly selects the shared private `LIFT_SELFHOST_FLAGSMITH_*` credentials.

If normal credentials are absent, the evaluation CLI selects self-hosted credentials automatically. Never stop the shared stack.

The CLI writes one JSON score object to stdout and progress to stderr. npm adds its usual command preamble; `npm run --silent eval:evolution -- ...` produces a clean JSON stream. A dry-run has `score: null`, since no statistical lift was measured. It stops after generation 1: inventing parents without results would be misleading.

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

`--targets` is a JSON array of `{url, task}` records. A task supplies `entry` click selectors, `fields` (`selector`, test `value`, optional `check`), `submit`, and a visible `success` selector. These are an adapter for the task, not scoring branches. The shipped checkout file is an example adapter. Other tasks use their own contracts. There are no hostname-, fixture- or arm-name outcome branches in the new task runner.

Remote traffic requires an already integrated Lift/Flagsmith site with the runtime marker; an arbitrary uninstrumented external URL can be gated but cannot honestly supply experiment traffic.

| Persona              | Measured capability                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------ |
| Mouse                | Entry actions, field completion, actual submit and visible success                         |
| Keyboard             | Real Tab, typing, Space/Enter; must reach and activate the submit with visible focus       |
| Screen-reader proxy  | Browser accessibility-tree roles/names for actions and fields, then actual task completion |
| Low vision           | Actual 200% zoom, axe contrast, viewport overflow, then task completion                    |
| Motor/tremor proxy   | Seeded pointer offset on the actual submit hit target; success must become visible         |
| Cognitive-load proxy | Measured visible field/word burden under configured limits, then actual task completion    |

After a persona succeeds, every arm shares exactly the same seeded keep probability. A renamed arm does not gain a success rate. Screen-reader, motor and cognitive personas are bounded browser proxies, not human disabled-tester validation. Motor simulation currently perturbs submit, not every pointer action. Contrast and target heuristics cover the served states tested, not every possible interaction state.

The runtime's conservative CSS operations support spacing, typography, wording, labels and semantic form controls; arbitrary layout/script rewrites remain forbidden.

## Checkpoints and reproducibility

State and per-identity traffic checkpoints are written under `LIFT_ORCH_STATE_DIR` (default `orchestrator/data/evolution/target-N`). `--resume /absolute/run-state.json` re-reads actual Flagsmith results. It rejects changes to the pre-registered cohort, persona mix, gate and selection/search controls; concurrency can be reduced. If traffic was interrupted, only unfinished identities receive browser attempts.

Previously observed occurrence events may be replayed after checking the assignment; Flagsmith occurrence metrics count converted identities, so delivery recovery does not invent new attempts or conversions. The checkpoint records the original measured outcome, not a new simulated success draw.

```bash
nice -n 15 npm run --silent eval:evolution -- --config config.json \
  --targets targets.json --resume /absolute/run-state.json
```

New runs use `rngMode: "seed-generation-v1"`: persona/dropout draws depend on the seed and generation, independently of the run nonce. Flagsmith owns sticky arm allocation. Legacy saved runs without an RNG mode resume in `run-id-v0` to preserve their original cohort draws.

On a shared machine use concurrency 1 (2 max) and one recording job. Set `cacheDir` to a private local directory. Source/model/schema/prompt changes intentionally invalidate cache entries. Invalid drafts stay cached as evidence; no secrets are sent in the prompt or cached.

Metrics include best-arm lift against its reported reference experiment's control, accepted champion lift, gate kill rate, generation count/stop reason, actual LLM calls/cache hits and counted Flagsmith HTTP requests. A resumed invocation labels its request count scope. Counts cover the runner and served browser SDK, not independent manual dashboard browsing.

Wall-clock is measured; time saved is compared with an explicitly **estimated**, itemised manual baseline (55 minutes/generation plus 10 minutes/candidate). No human manual run has been timed.

## Verification

```bash
nice -n 15 npm run typecheck
nice -n 15 npm run test:unit -- --maxWorkers=2
LIFT_PORT=4163 GEMINI_API_KEY= GROQ_API_KEY= LIFT_LLM_API_KEY= \
  nice -n 15 npx playwright test -c playwright.orchestrator.config.ts --workers=1
```

Browser tests use an independent contact form, exercise all six personas, move a real keyboard barrier between renamed arms, and reject a runtime-valid semantic regression. The legacy axe gate is covered too. A deliberately hostile gate self-test is separately labelled; it never becomes eligible for traffic even if a detector misses it.

Provider reference: [Gemini generateContent API](https://ai.google.dev/api/generate-content), [structured output](https://ai.google.dev/gemini-api/docs/structured-output). The provider schema constrains output shape; local validation and the served-page gate remain authoritative.

## Original runner

The compatible `npm run orch` path uses a deterministic template mutator, with an optional LLM provider. Its commands and historical sample settings differ from the population runner above.

The original runner coordinates typed modules, writes a terminal event log and serves a local timeline at `http://127.0.0.1:4177/`.

The **Flag module** creates Flagsmith resources (multivariate flag, conversion metric, experiment) and later completes/pauses them. The mutator is a **deterministic template mutator; LLM path available with a key**.

Dry-run is the default. `--apply` mutates self-hosted Flagsmith. Rollout happens only on a second invocation with `--approve <experimentId>` **and** a TTY prompt where someone types `APPROVE <id>`. There is no non-interactive production bypass. At approve time the runner re-fetches Flagsmith `/results` and re-checks `chance_to_win`; it does not trust `run-state.json`.

Proof recordings type that phrase with the recording harness standing in for the human approver (disclosed on screen; see the [evidence index](evidence/README.md#gated-evolution)).

Flag names must use the `lift_orch_` prefix. Features carry the description marker `Lift orchestrator gated accessibility variants`. Foreign flags are refused. `--cleanup` archives only prefix+marker flags; unsupported archive endpoints leave history intact.

### Modules

1. **Scanner** — Playwright + axe-core on the demo checkout page.
2. **Mutator** — Deterministic template mutator; LLM path available with `GROQ_API_KEY`, `GEMINI_API_KEY`, or `LIFT_LLM_API_URL` + `LIFT_LLM_API_KEY` (OpenAI-compatible POST). PatchSpec templates from axe violations (labels, contrast, full treatment) plus a hostile canary: parseable `#767676` on white `.lede` plus raw checkbox promotion. The rendered runtime guard rejects its contrast decrease before axe. The gate test separately applies an allowlisted but invalid `aria-required` on a paragraph; runtime accepts it and axe rejects `aria-allowed-attr`, covering both layers. Generation 2 labels control `Control = gen-1 champion <id>` in the Flagsmith experiment name/hypothesis. The ceiling note is derived from the champion spec (UA `:focus-visible` on Place order when the spec has no focus-visible op).
3. **Gatekeeper** — Applies each candidate with `runtime/runtime.js` in a real browser and re-runs axe **before** any traffic. Generation ≥ 2 gates against an axe baseline with the **champion applied**.
4. **Flag** — Drives Flagsmith (CLI v2 `feature create` / `variant add` when available, Admin API otherwise). Creates the conversion metric and experiment, then starts it. Variant payloads are gated spec ids (`^[a-z0-9-]{1,40}$`). Dashboard links use the real environment key in the URL.
5. **Traffic** — Mouse (70%), keyboard (10%), screen-reader (10%), and low-vision (10%) personas (Playwright) under a sticky `lift_vid` identity. Conversion is what that persona actually does on the served variant: keyboard must Tab/Enter to submit and the focused submit must show a visible outline or box-shadow vs unfocused (WCAG 2.4.7, `focus_visible` barrier, same check on every arm), screen-reader uses the accessibility tree (unlabeled controls fail), low-vision fails if essential copy contrast is below 4.5:1 (computed styles). Every arm then shares the same seeded random keep rate (`SHARED_KEEP_RATE`, not a per-variant table). The RNG seed (`LIFT_TRAFFIC_SEED`, default `20261127`) and `runId` (`LIFT_RUN_ID`) are logged. Persona timeouts and `persona failed` errors are logged per arm and abort above about 2%. The site’s own Flagsmith path serves the variant; a `data-lift-applied-variant` runtime marker must match or the visit is dropped (no `trackEvent`) and the run aborts. Generation ≥ 2 requires `/orch-specs/control.json` (`orchControlSpecRequired`); a missing spec leaves an empty marker so traffic aborts. Labelled SIMULATED. `?lift_variant=` mock override is on only during scan/gate, not during traffic.
6. **Analyst** — `GET .../experiments/{id}/results/`. Recommends a winner only if `chance_to_win >= 0.95`; otherwise **keep collecting**. Prints a readable decision line (`Flagsmith: N% | Agent threshold: 95% | Decision: KEEP COLLECTING` or `APPROVE`). Flagsmith withholds inference until each arm has **50 identities and 5 conversions**; when an arm is under that floor the analyst prints `results withheld (<50/arm)`. Default `--traffic-n 220`. `LIFT_ORCH_MAX_EXTRA_ROUNDS` defaults to **0** (one pre-registered look). When extra rounds are 0, the look waits for at least `0.98 × visits` identities. Extra rounds are opt-in. Proof recordings use `--traffic-n 1000` (T2) / `400` (L2 gen-1) / `240` (L2 gen-2, disclosed). `--results <id>` re-fetches `/results` and prints the same analyst line; it does not write `run-state.json`. If Flagsmith status is `completed` it reports `completed; rolled out <arm>`. No fewest-axe-hits fallback.
7. **Human approval** — A winner pauses at `WAITING_FOR_HUMAN_APPROVAL`. Below 0.95 the phase is `KEEP_COLLECTING`. `--approve <experimentId>` plus typed `APPROVE <id>` on a TTY.
8. **Rollout** — Completes the experiment, sets the environment-default featurestate (`identity==null && feature_segment==null`) winner to 100% / losers 0%, and deletes losing multivariate options. A control winner verifies every variant allocation is 0% and skips the featurestate PATCH. Unknown arms throw. If generation 2 stays below 0.95: **Gen-2 inconclusive (chance_to_win X < 0.95 after N visits); champion stays**.

### Commands

```bash
npm run orch                 # dry-run: scan, mutate, gate, pause
npm run orch -- --apply      # also create flag/metric/experiment and send traffic
npm run orch -- --approve 12 # TTY: type APPROVE 12 to roll out
npm run orch -- --results 12 # print live analyst decision for experiment 12
npm run orch -- --cleanup    # archive lift_orch_ flags with the orch marker
npm run orch -- --generations 2 --apply   # L2: pause gen-1, champion becomes control
npm run orch -- --from-generation 2 --generations 2 --apply  # resume gen-2 from run-state.json
npm run orch:selfhost        # official compose in a scratch dir, image 2.295.2
```

`--allow-remote` is required for any non-loopback `FLAGSMITH_API_URL`, `FLAGSMITH_ADMIN_API_URL`, `FLAGSMITH_EVENTS_URL`, or site URL. Keys and tokens are never printed. Bootstrap credentials come from env (`FLAGSMITH_BOOTSTRAP_EMAIL` / `FLAGSMITH_BOOTSTRAP_PASSWORD`); there are no defaults.

### Time saved

Manual estimate for one checkout run: **vs est. manual 115 min (itemised estimate)** (scan 10, write specs 40, re-axe 20, Flagsmith UI 15, personas 20, read/rollout 10). The runner reports wall-clock versus that estimate at the end of a run.

L2 (`--generations 2`): generation 1 must produce a Flagsmith winner (`chance_to_win` from `/results`). That champion becomes **control**, labelled in Flagsmith as `Control = gen-1 champion <id>` (payload key remains `control`). Gen-1 is paused before gen-2 starts. New challengers are re-gated against the champion-applied axe baseline, then a new experiment starts.

The gen-1 champion is already at the measured keyboard ceiling (UA `:focus-visible` on Place order).

If the run crashes after an experiment has started, a `try/finally` pauses it.

### Self-hosted Flagsmith

Compose runs **outside** the repo (`~/.lift-flagsmith-2.295.2` or `$LIFT_FLAGSMITH_SCRATCH`). The script downloads `docker-compose.yml` from the **v2.295.2** tag, binds `127.0.0.1:8000`, overrides Django/Postgres secrets with random values stored in the scratch `.env`, and never uses sudo. `EXPERIMENTATION_ENABLED` is on in the official file.

Warehouse: Flagsmith database (`warehouse_type=postgres`, `config.source=flagsmith_database`).

If `migrate-db` fails on a VM, `sudo sysctl -w net.bridge.bridge-nf-call-iptables=0` on **your** VM is acceptable. It is not in repo scripts.

Config from env: `FLAGSMITH_API_URL`, `FLAGSMITH_ADMIN_API_TOKEN`, `FLAGSMITH_ENVIRONMENT_KEY`, `FLAGSMITH_SERVER_KEY`, `FLAGSMITH_PROJECT_ID`.

The Flagsmith UI experiment URL includes the public client environment key. That key is acceptable in recordings; URLs are never faked with `history.replaceState`. If you must hide it, blur only that region with ffmpeg.
