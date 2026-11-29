# Record the edge Worker

With your local Flagsmith instance running at `http://127.0.0.1:8000` and its public client key in ignored `edge/.dev.vars`, run:

```sh
npm run edge:put-spec -- runtime/checkout-treatment.json
npm run edge:record
```

`live.mjs` starts the edge-origin server, Wrangler and headed Chromium. It prepares the scenes; a separate recorder captures the browser and terminal. The retained recordings use self-hosted Flagsmith 2.295.2 and continuous headed-browser capture, including the address bar.

The four scenes show original versus repaired checkout, a native flag weight change, fail-open when Flagsmith is stopped, and the same `lift_vid` after reload. [Watch the evidence](../../docs/evidence/README.md#edge-runtime-and-historical-fixtures).

Use a fresh browser profile. Keep credentials, shell history and `edge/.dev.vars` out of frame. Stop only an instance you own; leave shared services running.
