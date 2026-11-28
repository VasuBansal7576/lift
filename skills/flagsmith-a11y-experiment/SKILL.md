---
name: flagsmith-a11y-experiment
description: Gate an accessibility change, run a Flagsmith experiment through the official CLI, roll out its winner after TTY approval, and clean up recorded stale flags. Use for a Flagsmith accessibility experiment or its rollout and cleanup.
license: MIT
---

# Flagsmith accessibility experiment

Requires the Lift repository, Node 20+, `npm ci`, Playwright Chromium, a reachable Flagsmith instance, and a POSIX TTY for rollout. Docker is needed only to self-host.

Run from the Lift repository. Execute the packaged scripts; read their compact JSON rather than their implementation. Credentials come from `~/.config/lift/lift.env`, using the `LIFT_SELFHOST_` namespace. Bootstrap a local instance with `npm run selfhost:up` when requested.

## Whole job

1. Run `bash skills/flagsmith-a11y-experiment/scripts/run.sh` for the default dry-run. Check the plan and the axe gate: the intentionally bad demo variant must fail; the good variant must pass.
2. When the user authorizes a local experiment, run the same command with `--apply --start --flag <unique-name>` in a real TTY. It creates a feature and keyed variant through CLI commands, holds treatment at 0%, then gates the actual served control and treatment using an isolated identity override. Only a passing served gate can start the experiment through `flagsmith api`.
3. The workflow sends **SIMULATED** conversions from 200 real SDK identities (seed 20261127). They follow measured demo barriers and equal base rates; these are not real customer results. It polls Flagsmith's results and prints per-arm `chance_to_win`.
4. Stop for the user to read the result and type exactly `APPROVE <experimentId>` into the controlling TTY. Do not type approval for the user. The workflow re-reads results, refuses a changed winner or probability below 0.95, completes the experiment, and verifies the winner's allocation.
5. Confirm `stale-flag-deleted` in the final output. Cleanup matches both recorded name and id, then deletes by id. The winning flag stays in place. For a later explicit cleanup request, use [scripts/cleanup.sh](scripts/cleanup.sh); review its dry-run before `--apply`.

The bundled full run targets Lift's checkout demonstration. For an application's own URLs, use [scripts/scan.sh](scripts/scan.sh) and [scripts/axe-gate.sh](scripts/axe-gate.sh), then the flag, experiment and rollout scripts described in [references/workflow.md](references/workflow.md). A fixture gate alone never authorizes traffic on another application.

## Mutation boundaries

- `--apply` is required. `--dry-run` takes precedence. `--start` also requires this run's served gate.
- All Admin, SDK, CLI and events URLs must be loopback. A remote instance requires explicit `--allow-remote`; production also requires `--confirm-prod`. These switches express the user's choice, not an agent's permission to choose a different target.
- Reusing an unrecorded feature requires `--reuse-flag`. A running experiment prevents regating/resetting that feature.
- No TTY, blank input, a wrong id or a failed completion means no rollout. `LIFT_RECORD_HARNESS=1` only prints a disclosure; it does not bypass the TTY check. Use it only for an explicitly requested local recording demonstration, labelled as harness approval.
- Keep private credentials out of tool output and recordings. Fail open on SDK outage; do not claim WCAG compliance from axe results.

If a CLI operation fails, consult [references/cli-vs-api.md](references/cli-vs-api.md). For token measurement, see [TOKENS.md](TOKENS.md).
