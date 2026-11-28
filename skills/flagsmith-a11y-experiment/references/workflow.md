# Application workflow

Wrappers resolve the Lift repo from their own location: install or copy the whole repository. `npm ci` and `npx playwright install chromium` supply dependencies. Repairing HTML is application work; these scripts never do it.

```bash
bash skills/flagsmith-a11y-experiment/scripts/scan.sh --url <page>
bash skills/flagsmith-a11y-experiment/scripts/axe-gate.sh --control <url> --variant <url>
bash skills/flagsmith-a11y-experiment/scripts/create-flag.sh --name <flag>
bash skills/flagsmith-a11y-experiment/scripts/create-experiment.sh --flag <flag>
bash skills/flagsmith-a11y-experiment/scripts/rollout.sh --flag <flag> --experiment-id <id>
bash skills/flagsmith-a11y-experiment/scripts/cleanup.sh
```

- Mutations need `--apply`. The axe gate rejects new rule ids or increased affected-node counts; exit 2 means rejected.
- `create-experiment` starts no traffic. Only the demo runner has the served start gate; another application must build its own served gate and wiring first. Demo fixtures are not evidence about that application.
- `rollout` waits by default (exit 3). It needs a running experiment for the feature, reads actual results and prompts for the exact TTY approval.
- `cleanup` considers only `createdFlags` in the gitignored `last-run.json`, matching name plus id. Never edit that ledger to claim someone else's flags.
