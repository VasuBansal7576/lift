# Official CLI v2 transport

Docs: https://docs.flagsmith.com/integrating-with-flagsmith/CLI (checked 2026-11-28).

`npm ci` installs the official `@flagsmith/cli` v2 binary; the wrapper prefers it, then `~/.local/bin/flagsmith`, then PATH. The management credential goes in the child environment, never argv.

- Create: `flagsmith feature create <name> --value control --enabled --json --no-input`
- Key variant: `flagsmith feature variant add <name> --value treatment --key treatment --weight 0 --json --no-input --yes`
- Allocate: `flagsmith flag update <name> --weight treatment=<percent> --json --no-input --yes`
- No native experiment verb in v2.0.0: metric, start, results, completion, identity gating and cleanup use `flagsmith api /api/v1/... -X <method> --input - --json --no-input`.

SDK evaluation and events use the official SDK. Bootstrap uses unauthenticated session HTTP to create the first account and organisation credential.

On error, stop and report the redacted output. Never fall back silently from a failed skill CLI mutation to another transport. Self-hosted experiments need a connected Postgres warehouse and `EXPERIMENTATION_ENABLED=true`.
