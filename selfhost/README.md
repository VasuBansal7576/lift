# Lift with open-source Flagsmith (T3)

A reusable TypeScript client, live flags/results dashboard, and local Cloudflare Worker starter around self-hosted Flagsmith. It runs locally; nothing here deploys a public Worker.

## Start Flagsmith

Node 20+, Docker Compose (Docker Desktop or Colima), and Playwright Chromium are required.

```bash
npm ci
npx playwright install chromium
npm run selfhost:up
```

The last command starts compose project `lift-selfhost`, waits for health, and idempotently creates the local account, organisation, project, Development environment, Postgres experiment warehouse, and sample flag. UI/API: **http://127.0.0.1:8000**. The task processor is not published. Images are pinned to OSS Flagsmith 2.295.2.

Credentials and compose secrets are generated into `~/.config/lift/lift.env` (0600), under **`LIFT_SELFHOST_`** prefixes; unrelated cloud variables are preserved. To see your generated login, read the `LIFT_SELFHOST_FLAGSMITH_BOOTSTRAP_EMAIL` and `LIFT_SELFHOST_FLAGSMITH_BOOTSTRAP_PASSWORD` entries privately. Bootstrap never prints credentials. Public ids and the demo's public client configuration are generated under gitignored paths.

On the shared hackathon Mac, the private login handoff is `/Users/vasu/Desktop/lift-ops/selfhost-access.md`. Leave the shared stack running. `npm run selfhost:down -- --yes-shared` is the explicit opt-in stop command. The recorder and skill never call it. If Colima has stopped, use only `colima start`; do not restart, delete or prune it.

The compose file is derived from [Flagsmith's official Docker setup](https://docs.flagsmith.com/deployment-self-hosting/hosting-guides/docker). Deviations: pinned image, generated secrets, compose-owned container names, loopback API binding, and an unpublished processor. The built-in Postgres warehouse is an evaluation setup, not a production warehouse.

## Run the demo and dashboard

```bash
npm run site -- --selfhost --port 4120
npm run selfhost:dashboard -- --port 4121
```

Open http://127.0.0.1:4120/checkout/ and http://127.0.0.1:4121. The demo uses the real SDK against the local API. The dashboard lists flags, keyed variant weights, rollout state, and actual experiment counts/probabilities. Demo conversions are labelled **SIMULATED**.

## Run the Worker integration

```bash
npm run selfhost:edge -- --config selfhost/edge.example.json
# default: control only, no treatment traffic
npm run selfhost:edge -- --config selfhost/edge.example.json --apply
# gates the served repair before allocating the configured percentage
```

Run one of those commands at a time. The example starts an unmodified demo origin on 4124 and the real local Worker on **4122**. It creates `lift_edge_s1`, puts the validated patch spec into local KV, and supplies the local Flagsmith URL/public environment key to Wrangler at runtime. It does not change `edge/.dev.vars` or embed a key in tracked config.

`--apply` scans actual Worker responses at control and at a gate-only identity override. New/increased axe violations reject allocation. The override is removed afterwards. A running experiment blocks resetting a feature. The Worker preserves the original page when evaluation fails.

Copy `edge.example.json` for another origin/spec: set `origin`, omit `originPort` when supplying your own server, set `specFile`, `specId`, `gatePath`, `flagName`, `workerPort`, `treatmentPercent`, and `evalTimeoutMs`. It does not generate patches for arbitrary sites; the spec must already implement that site's repair. The existing checkout spec is a demo, not a universal accessibility fix. Use a separate origin/Worker port pair for concurrent copies.

## Reuse the client

Import `selfhost/src/index.ts` from an ESM TypeScript file:

```ts
import { createLiftSelfhost, loadSelfhostEnv } from './selfhost/src/index.ts';
const lift = createLiftSelfhost(loadSelfhostEnv());
const flags = await lift.listManagedFlags();
const experiments = await lift.listExperiments();
```

`createLiftSelfhost(env, undefined, 'cli')` routes management through official CLI v2. Native feature/variant/weight verbs cover supported operations; `flagsmith api` covers experiments and id-based cleanup. The default client uses Admin HTTP for dashboard/integration callers. Bootstrap uses HTTP to obtain the first credential. `npm ci` installs the official CLI locally.

`loadSelfhostEnv()` maps the namespaced central configuration to the client fields. You may also pass an explicit `SelfhostEnv` to reuse the client with a different Flagsmith instance. Low-level client methods assume caller authorization; packaged skill workflows enforce dry-run, URL and production guards.

## Packaged Agent Skill (T4)

Start with [SKILL.md](../skills/flagsmith-a11y-experiment/SKILL.md). Its scripts depend on this repository, not a standalone npm package.

```bash
npm run skill:a11y                            # dry-run; exit 3 = waiting
npm run skill:a11y -- --apply --start --flag my_a11y_demo
```

The whole bundled run gates the served checkout demo, starts a real Flagsmith experiment, sends SIMULATED SDK events, reads real results, and prompts for `APPROVE <id>` from `/dev/tty`. It completes/pins only after exact approval and a fresh results check, then deletes the run's stale flag by recorded name and id. Remote mutation needs `--allow-remote`; production needs `--confirm-prod`. No TTY means no rollout. The winner remains in place.

[Measured agent usage and reproduction](../skills/flagsmith-a11y-experiment/TOKENS.md) includes provider-reported counts for a complete coding-agent run, not just a file-size estimate.

## Capture and verify proof

`npm run selfhost:record -- --port 4123` starts a browser terminal backed by one owned POSIX PTY. Capture it in a fresh browser profile with tab recording/Playwright `recordVideo`. Input/output stays local to that terminal; it uses no desktop input tool, screen capture, browser process search or global process kill.

`npm run selfhost:proof-up` cold-starts **only** the separate `lift-selfhost-proof` project on 8010. Migrations execute with their logs hidden. Health updates one terminal line. Its credentials use `LIFT_PROOF_` entries in the same central secret file. It never downs port 8000.

The live terminal aborts on a private credential or server-style key. That assertion does not hide or replace output. Before publishing any clip, OCR at **2 fps plus scene changes** and run strings/freezedetect:

```bash
nice -n 15 python3 scripts/proof-scan.py path/to/clip.mp4 --report artifacts/scan.json
```

Requires ffmpeg and Tesseract. Identical PNGs reuse OCR by content hash; sample coverage is reported explicitly; `--every-frame` is available for an unshared machine. The scanner reports frame/time on a hit without printing its text. Commit only passing final clips; raw captures remain outside git.

```bash
npm run typecheck
npm run test:unit -- --maxWorkers=2
npx playwright test --config playwright.selfhost.config.ts
```

The last check exercises the real shared self-hosted API and Worker using its own temporary feature and ports 4125/4126. Unit tests do not need Docker.

For scripted Playwright capture, `recordBrowserProof({url, outFile: 'proof.webm', run, privateValues})` is exported by the module. It owns a fresh browser/context, scans the actual DOM (including form values, attributes, open shadows and same-origin frames) throughout `run`, and removes aborted output. The `run(page)` callback performs real Playwright input. Run one capture at a time and close it when finished; convert/scan the resulting WebM before publishing. The supplied final clips were captured through the shared preview tab recorder instead.

### Dashboard lifecycle and local tidy

The Lift dashboard groups flags by explicit description markers: `[lift:active]`,
`[lift:test]`, and `[lift:archived]`. Test, archived, and unclassified legacy flags
start collapsed. Unknown names never imply active ownership or permission to
remove anything. Existing exact owner-provenance descriptions can remain unchanged.
New edge integrations and skill-created flags carry a marker; interrupted local
creations are also appended to ignored `selfhost/run-ledger.jsonl` with ID, name,
origin, project, purpose, and timestamp. Use `lifecycle: "test"` in an edge test
configuration; reusable integrations default to active.

`npm run selfhost:tidy` is a dry-run. `--apply` deletes only explicitly recorded
throwaway tests whose **current ID and name both match**, whose description still
contains `[lift:test]`, and which have no running experiment. Active, archived,
unknown, mismatched and missing flags stay. Every configured API endpoint must use
the same loopback origin; there is no remote override and production environments
are refused. Flagsmith Cloud is never a tidy target.

By default it reads the local creation ledger and skill last-run file. To inspect
an older local Lift run, pass `--ledger /absolute/path/to/run.log` (repeatable).
Legacy logs qualify only explicit successful `stale-flag` creation events, never
all `createdFlags` or flag-name patterns. New structured records qualify only
`purpose: "throwaway-test"`; recorded origin/project must match this local instance.
A marker alone is insufficient. Retain logs for interrupted runs; absent provenance
means a flag stays for manual review. Tidy does not remove experiments or metrics.
