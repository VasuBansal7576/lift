# Live demo

```mermaid
flowchart LR
  Visitor --> Edge[Edge Worker · L1 production path]
  Edge --> Flagsmith[Flagsmith · visitor flag decision]
  Flagsmith --> Runtime[Lift runtime · reversible repairs]
  L2[L2 · gated variant evolution] --> Flagsmith
  L3[L3 · consent and coarse need state] --> Flagsmith
  Guardrail[Guardrail · per-need checks + human approval] --> L2
  Pages[GitHub Pages demo · static fixture] --> Flagsmith
  Pages --> Runtime
```

The public demo is a static client-runtime demonstration, with no Worker or Admin API running in the browser. It reuses the Northline checkout fixture and declarative repair runtime. Its dedicated `lift_s14_simulated_demo` flag assigns a sticky identity to control/treatment.

Comparison buttons send `lift_s14_mode` to dedicated Flagsmith segment rules; the UI displays the actual returned flag, applied variant and SIMULATED exposure status. The separate `lift_s14_simulated_calm` flag controls a consented manual L3 trigger. Raw form values stay in the browser. The top readout includes a hashed visitor label, returned variant, original evaluation time and sent/queued exposure state.

Per-visitor session caching reuses each comparison for five minutes without new evaluation or exposure requests. Any request failure clears the cache and restores the original; HTTP 429 is identified as a rate-limit/quota response with a 60-second retry cooldown (30 seconds for other failures).

## Before → after numbers

| Measured on this exact demo checkout | Before | After | Evidence |
| --- | ---: | ---: | --- |
| axe violation rules, checkout visible | 3 | 0 | [Build gate evidence](../demo/live/audio/evidence.json); [actual before tree](../demo/live/audio/before.txt), [after tree](../demo/live/audio/after.txt) |

These are fixture measurements, not results about disabled users. The audio is generated at build time from those real Chromium accessibility trees using local speech synthesis, not a screen-reader recording. Audio uses `preload="metadata"` so durations appear before playback; the first paint does not wait for Flagsmith.

X-ray outlines and before/after tags are aria-hidden, and the build verifies that enabling them leaves the shop’s accessibility tree unchanged. A fresh local tab under Fast 3G emulation painted in **1.296 seconds** against a 10-second target ([measurement](../recordings/s14/cold-paint.json)); public Pages performance still needs an after-merge check.

## Limits & guardrails

- All demo flags, identities and events are **SIMULATED**. Manual comparisons do not establish a winning arm, conversion lift or statistical significance. No payment or purchase occurs; use invented values only.
- No compliance claim. axe catches a subset of barriers; keyboard checks and tree narration do not replace disabled-user testing.
- Human approval governs production flag changes and rollouts. This demo only changes visitor traits on dedicated demo flags. Admin credentials stay local; the public bundle contains only a client environment key.
- Fail-open: consent is required before any Cloud evaluation. Missing/invalid/unreachable Flagsmith restores the original shop. Undo reverses repairs and calm mode; Stop clears demo consent. Previously created Cloud identity data is not deleted by stopping.
- L3 here is a consented manual demonstration using the existing response module, not passive disability inference. Only a coarse boolean goes to Flagsmith.
- Cached lookups expire after five minutes and retain the original evaluation time. There is no background polling: an open page keeps its applied view until another comparison, reload or Undo. Any observed HTTP/network failure invalidates prior choices and fails open.
- Public availability and public-host performance must be verified after the reviewed change reaches main. The PR build uploads an artifact; only main deploys to Pages. After the main deployment succeeds, run `npm run demo:verify-live` and open a fresh tab to verify Cloud, audio and Undo. Recheck the live URL within 24 hours of submission.

Reproduce the public artifact: `npm ci && npm run demo:build && npm run demo:audio && npm run demo:scan && npm run test:demo` (Chromium and `espeak-ng` required for the build-time gate/audio job). The local one-command launcher uses the committed narration and does not require Chromium or speech tools. Full proof: [Live-demo evidence](evidence/README.md#live-demo).
## Per-need experiment guardrails

[Guardrail CLI and dashboard](../guardrail/README.md) scan existing Flagsmith multivariate flags for per-need task lockouts, report Bayesian sample sizes and intervals, and propose audited segment overrides or bounded Thompson allocation changes. Scans are read-only; every write needs a content-bound `APPROVE` phrase at a real TTY. Uses the Persona Panel runtime.

## Review a public URL

Run `npm run instant` and open the printed local URL. Scans stream automated findings separately from heuristic review suggestions, then show the full safety-gate verdict. On macOS, **Hear your page** plays synthetic speech from Chromium's real accessibility tree, with downloadable audio/transcripts and an amplitude waveform.

It is not a real screen reader or compliance certification. `npm run instant -- --controls` connects the existing guarded Flagsmith Approve/Undo controls; a plain local preview configures no traffic.

CLI: `npm run lift -- scan https://example.com --hear --out artifacts/review` (`--record` adds audit footage). The optional structural template library defaults off (learning also off); enable it explicitly to evaluate reuse. The same gate still runs on every newly bound template. `fixer/config.json` contains timing/model/library tunables; `npm run --silent eval:s11 -- --config <file> --targets <file>` emits the JSON score.

See [measured speed evidence](evidence/preview-timing.md), [frozen library evaluation](evidence/template-reuse.md) and [native delivery proof](evidence/native-delivery.md).

`npm run lift -- native <result.json> --out artifacts/native` prepares and separately gates an HTMLRewriter bundle for supported declarative repairs, including JavaScript-disabled checks. `lift edge` uses a successful attached native bundle locally. Unsupported or changed input fails open; guard-dependent/dynamic CSS stays on the ordinary client route. Native warm-delivery timings are distinct from a new URL's scan and gate.
