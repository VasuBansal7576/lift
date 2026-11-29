---
name: flagsmith-a11y-experiment
description: Gate an accessibility change, run a Flagsmith experiment through the official CLI, roll out its winner after TTY approval, and clean up recorded stale flags. Use for a Flagsmith accessibility experiment or its rollout and cleanup, audit an existing multivariate experiment for per-need regressions, or protect a need segment.
license: MIT
---

# Flagsmith accessibility experiment

Needs the Lift repo, Node 20+, `npm ci`, Playwright Chromium, a reachable Flagsmith and a POSIX TTY for rollout. Run from the Lift repo. Execute the scripts and read their compact JSON (`--verbose` for full output); don't read their source. Credentials: `~/.config/lift/lift.env`, `LIFT_SELFHOST_` namespace. Run `npm run selfhost:up` only when asked.

## Whole job

1. Dry-run: `bash skills/flagsmith-a11y-experiment/scripts/run.sh`. The bad demo variant must fail the axe gate; the good one must pass.
2. With the user's authorization, rerun with `--apply --start --flag <unique-name>` in a real TTY. This creates the feature and keyed variant via CLI, holds treatment at 0%, and gates the served control and treatment through an isolated identity override, cleared afterwards. Only a passing served gate lets `flagsmith api` start the experiment.
3. Conversions are **SIMULATED** (200 SDK identities, seed 20261127, demo barriers, equal base rates), not customer results. Per-arm `chance_to_win` is printed after polling.
4. Stop. The user reads the result and types exactly `APPROVE <experimentId>` at the controlling TTY. Never type it for them. The workflow re-fetches results, refuses a changed winner or probability below 0.95, completes the experiment and verifies the winner's allocation.
5. Confirm `stale-flag-deleted`. Cleanup matches recorded name and id, deletes by id, and keeps the winner. For a later explicit cleanup, review [cleanup.sh](scripts/cleanup.sh) as a dry-run before `--apply`.

For an application's own URLs, use [scan.sh](scripts/scan.sh) and [axe-gate.sh](scripts/axe-gate.sh), then [references/workflow.md](references/workflow.md). A fixture gate never authorizes traffic on another application.

## Existing experiment guardrail (SIMULATED Panel)

1. Read-only: `npm run guardrail -- --selfhost --project ID --flag NAME --url URL --task TEXT --success-text TEXT --dashboard`. Omit `--selfhost` for Cloud; keys stay in the env file. Independent URL or accessibility success predicates are also supported; see `npm run guardrail -- --help`.
2. Read the compact default JSON (`--verbose` only if needed; full report/proposals stay on disk): breach, per-need counts/intervals and proposal IDs. Missing forcing is an infrastructure error. “Not enough data” is valid. These are SIMULATED task attempts, never human conversions. Review local Panel videos before proposing a change.
3. Review the exact proposal JSON and scope. Segment proposals route coarse `lift_need` traits to the best observed safety fallback; confident per-need winners remain separate from the overall winner. A hold moves an explicit variant to 0%.
4. With the owner at a real TTY: `npm run guardrail -- --selfhost --apply FILE --approve HASH`; the owner types exactly `APPROVE HASH`. Every write, including small reweights, needs this phrase. Changed/expired proposals or stale flag state refuse. Never type approval on behalf of a real owner.
5. Verify the native segment override and evaluation with the intended trait; rescan after each write. On partial failure, check the verified compensation or exact state-now/manual-undo summary before retrying. Optional `--report FILE --thompson` makes a bounded, dry-run allocation proposal only.

[Guardrail adapter, statistics and limits](../../guardrail/README.md). Existing experiment scans do not authorize new traffic or change production automatically.

## Mutation boundaries

- `--apply` is required; `--dry-run` wins. `--start` exists only on the demo runner and needs this run's passing served gate.
- Every mutation passes the plan-or-refuse guard. Admin, SDK, CLI and events URLs must be loopback. Remote needs `--allow-remote`; production-named environments also need `--confirm-prod`. These flags record the user's choice, not permission to pick another target.
- New flags start at 0% treatment. Reusing a flag absent from `last-run.json` needs `--reuse-flag`. A running experiment blocks regating or resetting its feature.
- Rollout needs a TTY line exactly `APPROVE <experimentId>`. No TTY, blank input, wrong id or failed completion means no rollout. `LIFT_RECORD_HARNESS=1` only prints a disclosure and never bypasses; use it only for an explicitly requested local recording, labelled as harness approval.
- Start and complete experiments only through these scripts, never through Flagsmith MCP tools.
- Keep keys, tokens and passwords out of output and recordings. Fail open on SDK outage. Never claim WCAG compliance from axe results.

CLI errors: [references/cli-vs-api.md](references/cli-vs-api.md). Measurements: [TOKENS.md](TOKENS.md).
