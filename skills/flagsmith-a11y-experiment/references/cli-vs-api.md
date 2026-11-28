# Official CLI v2 transport

[CLI documentation](https://docs.flagsmith.com/integrating-with-flagsmith/CLI), checked 2026-11-28.

`npm ci` installs the official `@flagsmith/cli` v2 binary locally. The wrapper chooses that binary first, then `~/.local/bin/flagsmith`, then PATH. It supplies the host-scoped management credential in the child environment, never argv.

- Create: `flagsmith feature create <name> --value control --enabled --json --no-input`
- Key the variant: `flagsmith feature variant add <name> --value treatment --key treatment --weight 0 --json --no-input --yes`
- Allocate: `flagsmith flag update <name> --weight treatment=<percent> --json --no-input --yes`
- Experiments have no native verb in v2.0.0. Metric lookup/create, start, results, completion, identity gating and id-based cleanup use `flagsmith api /api/v1/... -X <method> --input - --json --no-input`. The CLI handles authentication and API transport for the whole skill job.

The reusable dashboard/client can still use direct Admin HTTP. Bootstrap must use unauthenticated/session HTTP to create an account and its first organisation credential. SDK evaluation/events use the official SDK, not the management CLI.

On error, stop and report redacted output. Do not silently fall back from a failed skill CLI mutation to another transport. Self-hosted experimentation needs a connected Postgres warehouse and `EXPERIMENTATION_ENABLED=true`.
