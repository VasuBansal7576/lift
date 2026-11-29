# Run Lift locally

For a quick look, run `npm run demo` with Node 22+. It installs dependencies if needed and serves the sample shop at `http://127.0.0.1:4440/demo/`. Without keys, it labels the provider LOCAL / OFFLINE. Stop with Ctrl+C.

## Install

Needs Node 20+, npm and Playwright Chromium. Self-hosting also needs Docker Compose (Docker Desktop or Colima).

```sh
npm ci
npx playwright install chromium
```

**Self-hosted, one command after installation:**

```sh
npm run selfhost:up
```

This starts pinned OSS Flagsmith at `http://127.0.0.1:8000`, then bootstraps a local account, project and Postgres evaluation warehouse. Credentials are generated into `~/.config/lift/lift.env` with mode 0600 and are never printed. [Self-host guide](self-host.md).

```sh
npm run site -- --selfhost --port 4280
npm run selfhost:dashboard -- --port 4281
# Separate terminal: dry run first (exit 3 means waiting, not rollout)
npm run skill:a11y
```

Open `http://127.0.0.1:4280/checkout/`. To run the whole local CLI-backed experiment explicitly: `npm run skill:a11y -- --apply --start --flag my_a11y_demo`. It sends **SIMULATED** events, waits for real results, and requires `APPROVE <id>` at a TTY before rollout.

The worker starter is `npm run selfhost:edge -- --config selfhost/edge.example.json`; it starts at control only. [Integration settings](self-host.md).

**Flagsmith Cloud, free-tier path:**

1. Create your own Flagsmith account/project and Development environment. Enable its managed experiment warehouse and confirm it is connected.
2. In a private `~/.config/lift/lift.env` (0600), supply the organisation admin credential, public client environment key and private server-side evaluation key shown in [.env.example](../.env.example). Preserve existing entries. Set the four endpoints below; keep credentials out of tracked files.

   ```sh
   FLAGSMITH_API_URL=https://edge.api.flagsmith.com/api/v1/
   FLAGSMITH_ADMIN_API_URL=https://api.flagsmith.com/api/v1/
   FLAGSMITH_EVENTS_URL=https://events.api.flagsmith.com/
   FLAGSMITH_DASHBOARD_URL=https://app.flagsmith.com
   ```

3. Load that private file into your terminal, then bootstrap and run one fixture experiment:

   ```sh
   set -a; . ~/.config/lift/lift.env; set +a
   npm run bootstrap
   npm run experiment
   npm run site -- --port 4280
   ```

The legacy fixture runner can complete its experiment from Flagsmith’s decision; the L2 and Agent Skill workflows add an explicit approval stop. Local evaluation and batched bot events reduce Cloud API use. Watch your free-tier quota. [Methodology and simulation assumptions](how-it-works.md#scan-review-and-export).

**Scan an unfamiliar URL:**

```sh
nice -n 15 npm run scan -- https://example.org/path --out artifacts/site
npm run lift -- report artifacts/site/result.json --port 4282 --rollout 10
```

Open the local owner report to inspect the evidence and Approve/Undo. A scan is a preview, not a public deployment. [Worker integration, source export, watchdog and model settings](how-it-works.md#scan-review-and-export). Model keys are optional; rule/local-model paths are labelled. Respect site access restrictions.


## Verify

```sh
nice -n 15 npm run typecheck
nice -n 15 npm run test:unit -- --maxWorkers=2
nice -n 15 npm run test:e2e -- --workers=1
```

The runtime and CLI need Node 20+; the quick demo needs Node 22+. Use one browser worker and at most two unit-test workers on a shared machine.

Evaluation: [repairs](how-it-works.md#scan-review-and-export), [evolution](how-it-works.md#gated-evolution), [L3](how-it-works.md#session-support). Recorded results and their limits are in the [evidence index](evidence/README.md).
