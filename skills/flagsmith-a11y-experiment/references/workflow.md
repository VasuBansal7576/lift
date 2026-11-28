# Application workflow and script interface

All wrappers resolve the Lift repository from their own location; install/copy the entire repository, not only this directory. `npm ci` and `npx playwright install chromium` supply dependencies. The frontend/patch is application work: these scripts do not invent a repair for arbitrary HTML.

From the repository root:

```bash
bash skills/flagsmith-a11y-experiment/scripts/scan.sh --url <page>
bash skills/flagsmith-a11y-experiment/scripts/axe-gate.sh --control <url> --variant <url>
bash skills/flagsmith-a11y-experiment/scripts/create-flag.sh --name <flag>
bash skills/flagsmith-a11y-experiment/scripts/create-experiment.sh --flag <flag>
bash skills/flagsmith-a11y-experiment/scripts/rollout.sh --flag <flag> --experiment-id <id>
bash skills/flagsmith-a11y-experiment/scripts/cleanup.sh
```

Mutations need `--apply`. The gate rejects new rule ids and increased affected-node counts. Exit 2 means rejection. The individual experiment creator does not start traffic. Only the full checkout demo runner implements the served start gate; another application must implement its own served gate and wiring before starting a real experiment. Do not treat the demo fixtures as evidence about that application.

Rollout defaults to waiting (exit 3), requires a running experiment belonging to the specified feature, reads actual results, and prompts for exact TTY approval. Cleanup considers only the `createdFlags` entries in the gitignored `last-run.json` and matches name plus id; do not edit that ledger to claim ownership of someone else's flags.
