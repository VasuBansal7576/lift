# S11 speed evidence — initial phase 1 measurement

Measured 29 November 2026 on the shared Mac, one sequential browser run per engine, `nice -n 15`. Eight public training URLs were attempted in both runs. **Six completed in both; two failed.** Failed pages are retained below and excluded from successful-preview percentiles. This is a small training sample, not a claim about arbitrary sites.

Conventional median on the six matched completed pages: **21.47s → 10.19s**. Nearest-rank p90: **23.60s → 12.34s**. The initial raw summary used lower nearest-rank median; these conventional medians correct that summary definition.

| URL | Baseline seconds | Initial optimized seconds | Outcome |
|---|---:|---:|---|
| https://example.com/ | 18.14 | 7.58 | Gate passed in both; 0 repairs; eight complete axe passes per engine |
| https://info.cern.ch/ | 0.83 | 0.46 | Failed in both: fetch/HTML |
| https://www.python.org/ | 23.35 | 12.34 | Gate passed in both; 8 repairs; eight complete axe passes per engine |
| https://www.rust-lang.org/ | 20.68 | 9.70 | Gate passed in both; 0 repairs; eight complete axe passes per engine |
| https://www.djangoproject.com/ | 23.60 | 10.69 | Gate passed in both; 49 repairs; eight complete axe passes per engine |
| https://www.mozilla.org/en-US/ | 22.25 | 11.27 | Gate passed in both; 0 repairs; eight complete axe passes per engine |
| https://www.gnu.org/ | 27.24 | 3.75 | Failed in both: screenshot/HTML |
| https://www.kernel.org/ | 20.13 | 9.40 | Gate passed in both; 7 repairs; eight complete axe passes per engine |

## What changed

- Preserved stability attempts, full final axe passes, visual thresholds, runtime atomic validation, read-only request policy and regression checks.
- Reduced bounded navigation settle from 1200ms to 500ms and Tab presentation wait from 160ms to 32ms. The same 24-press keyboard budget runs on both sides.
- Non-recording scans omit recorder captions and their presentation waits.
- Collect DOM heuristics once after axe findings stabilize, rather than on every repeated axe pass.
- Keyboard candidate checks can be limited to the affected node; the final complete-page stability passes still run.
- Subsequent phase 1 refinements add serial context reuse, origin storage/cookie clearing and unique-class selector preference; final timings will be recorded separately.

Navigation already used `domcontentloaded`; this was not invented as a new improvement. Heavy-resource/font blocking was not introduced: the retained page/control/gate sees real resources. No hostname-specific repair rule was added. Existing cloud image batching and disk cache were retained; the measured training runs made **zero model calls**, so this table does not establish a vision/LLM speed-up.

Stage samples are in the JSON files below. `axe` includes all full passes; `gate_rescan` is an inclusive parent span containing its axe/DOM work. `spec_building` likewise contains any model time. **Do not sum overlapping spans.** Batch browser startup and npm process startup are outside the per-URL timing; the instant UI separately measures request-to-report wall time.

## Reproduce

```sh
python3 scripts/s11/heavy.py npm run eval:s11 -- --baseline --targets scripts/s11/training.txt --out artifacts/s11-baseline
python3 scripts/s11/heavy.py npm run eval:s11 -- --targets scripts/s11/training.txt --out artifacts/s11-optimized
```

`--baseline` extracts the pinned `8c55338` engine into a private temporary directory, instruments it, uses the installed locked dependencies, then deletes the temporary copy. It does not switch or mutate your checkout. The eval command emits one JSON score object to stdout (use `npm --silent run` to suppress npm banners); diagnostics go to stderr. Failure and blocked-gate penalties prevent a fast refusal from earning a good score.

Tunables are in `fixer/config.json`: settle/step/navigation budgets, existing safety thresholds, model/provider budgets, and opt-in structural-library learning/path. No tuning makes a cache hit transfer a gate pass.

Raw files: [baseline](s11-speed-baseline.json), [initial optimized](s11-speed-initial.json).
