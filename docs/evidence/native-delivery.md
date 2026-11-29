# native HTML delivery

The Worker can serve a previously gated declarative repair in the initial HTML. `HTMLRewriter` runs in actual workerd, not a DOM emulation. Native execution is opt-in (`LIFT_NATIVE_REWRITE=true`); the existing client route remains the default.

`npm run lift -- native artifacts/<scan>/result.json --out artifacts/native` independently verifies a native bundle. It binds the exact raw UTF-8 HTML, CSP, URL path/query, typed spec and target plan by SHA-256. Two untreated controls, stable full-page axe, task and visual checks run again. A separate browser with JavaScript disabled verifies the attributes and computed colours.

Approval/watchdog rechecks reject stale source/spec/CSP. Local preparation uploads a `native:<spec-id>` KV sidecar; there is no remote deploy command.

The Worker buffers both parsing passes: first verify every unique target and its exact attributes/text, then rewrite. Parse errors, source drift, missing bindings, CSP refusal, stale bundles, Flagsmith errors or byte-budget errors return the original response. Partial transformations never stream to the visitor. Control and native-only responses contain no Lift client script.

Flagsmith still selects the repair; Undo returns the control. Behavioural operations retain the guarded client runtime.

Supported native attributes are nonempty `aria-label`, `lang` and image `alt`. Guard-dependent attributes, decorative-alt removal and unsupported declarative operations decline native preparation. Colour rewriting requires foreground-only typed CSS, explicit opaque inline background, a script-free/self-contained document, static CSSOM proof, no external styles or conditional/dynamic states, and a compatible inline-style CSP.

Dynamic CSS stays in the client path. This conservative subset does not claim to rewrite arbitrary websites safely.

## Controlled measurement

On 29 November 2026, an **owned local synthetic page** was repaired using **real self-hosted Flagsmith** and the actual Worker/HTMLRewriter. No judge's site or public deployment was changed. The page's native bundle had three operations and zero client operations. JavaScript-disabled capture changed `textbox` to `Email address, textbox`, and `button` to `Continue to details, button`. Undo to 0% was independently verified.

| Scope                                         | Measurement |
| --------------------------------------------- | ----------: |
| One-time cold URL-to-gated preview            | 7,456.83 ms |
| Additional native preparation/gate            | 6,613.83 ms |
| Warm native HTML response, 20 samples, median |    20.32 ms |
| Warm native HTML response, nearest-rank p90   |    37.11 ms |
| Cold authoring / warm delivery median         |        367× |
| JS-disabled browser navigation, one sample    |    29.70 ms |

The 367× comparison is **author once, deliver many**. It is not a 100× improvement in a new site's safety gate, a cache hit-rate result, a network benchmark, or a production latency guarantee. One 287.77ms outlier remains in the sample. Initial source replay is controlled; Flagsmith evaluation is real. Twenty-four self-hosted evaluation requests were observed; no paid or cloud service was used.

The [raw measurement](s11-native-initial.json), [JavaScript-disabled video](../../recordings/s11/native-real-selfhost-js-disabled.webm) and [evidence index](README.md#preview-timing-and-native-delivery) retain this result. Reproduce with `python3 scripts/s11/heavy.py npx tsx scripts/s11/native-proof.ts`. The script owns and restores only its unique demo flag.

HTMLRewriter contract: [Cloudflare runtime documentation](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/). Buffering is intentional: stream errors can otherwise truncate a response after bytes have already reached a visitor.
