# structural barrier templates

The persistent library stores a previously gated **operation recipe**, never a label, caption, selector, colour, hostname or class token. Matching hashes the axe rule, normalized tag/role, input type, accessibility-related attribute shape and meaningful child-control skeleton. Layout wrappers, literal text and implementation classes/IDs/styles are excluded.

Source origin is retained only for provenance and cross-origin hit statistics.

On reuse, current page evidence must independently resolve the value: author title/placeholder/visible context, fresh image evidence or fresh computed contrast. Unknown image meaning never transfers from another image. The ordinary guarded runtime, untreated controls, stable full-page axe, bounded read-only tasks and visual regression gate still run for this site. A match is not approval.

Failed/unstable candidates never enter the library.

**Retained behind a config flag, disabled by default**, with learning off by default. Configure `fingerprints.enabled`, `.learn` and `.path` in the same fixer JSON as the existing rule/provider/gate tunables. Learning happens only after a passed gate and a resolved node/rule. Freeze `.learn=false` for evaluation. Malformed/oversized libraries fail the scan. Library writes are bounded and atomic; simultaneous writers should use separate paths.

## Evaluation protocol and outcomes

All public target lists are committed under `scripts/s11/`. These are developer-chosen public holdouts, not the private evaluation holdout. Models/OCR are disabled in both arms to isolate template reuse; these runs cannot establish a model-latency saving. All sites still receive their own full gate.

The paired script alternates off/on ordering, checks the library digest after every run, retains failed/blocked cases and marks cases that crossed the machine load limit. Incomplete interrupted pairs are archived before rerunning both arms.

1. Initial library trained on the eight original speed URLs plus the declared SQLite training page: nine attempts, seven completed/passed, two fetch failures. The initial exact-ancestry signature learned 20 recipes.
2. Frozen v1 holdout (Flask, Sphinx, Debian, FreeBSD): all four completed, three gates passed; Debian was withheld. **0 of 5 eligible barriers matched**. Cache-on median 13.661s, off 14.297s; paired ratio 1.043× is noise with zero hits, not evidence of acceleration. Both the unsuccessful protocol and its raw results are retained.
3. After observing that failure, semantic-structure-v2 dropped irrelevant wrappers and class/id/style attribute presence. The same nine-site training list yielded 60 cross-origin candidate hits, 55 retained by passed per-site gates. These are training results, not heldout generalization.
4. A fresh four-site list (Lua, Haskell, Erlang, OCaml) was declared before any v2 visits. **Four completed, three passed, Haskell withheld in both arms. One of seven eligible barriers matched (14.3%); that cross-origin operation passed OCaml’s own gate.** The frozen library was unchanged. Completed-pair cache-on median was 23.656s versus 23.782s off; median paired ratio 1.036×. These include the withheld Haskell run. Among the three passed pairs, medians were 20.395s on versus 21.132s off. This single sample per arm/site does not establish a significant cache speed-up. The earlier four sites are no longer called unseen after the revision.

The **100× new-site time-to-first-fix target is not established** by these data. On these zero-model samples, full browser checks dominate; template matching is deliberately unable to skip them. Native response delivery is a separate author-once/deliver-many result, documented in [native delivery](native-delivery.md).

```sh
python3 scripts/s11/heavy.py npm run --silent eval:s11 -- --config scripts/s11/reuse-train.json --targets scripts/s11/reuse-training.txt --library artifacts/s11-training-library.json --out artifacts/s11-training
python3 scripts/s11/heavy.py npx tsx scripts/s11/reuse-eval.ts --config scripts/s11/reuse-heldout.json --targets scripts/s11/reuse-heldout-v2.txt --library artifacts/s11-training-library.json --out artifacts/s11-heldout
```

`summary.json` reports eligible barriers, candidate/gated/cross-origin hits, frozen digest, completed-pair latency medians (including withheld gates) and all raw rows. `eval:s11` prints a JSON score penalizing failures/blocked gates and elapsed time, so a fast refusal does not earn a win.

Raw [v1 holdout](s11-reuse-v1.json), [v2 holdout](s11-reuse-v2.json), [frozen v2 library](s11-library-v2.json). Training measurements preceded the final asynchronous-probe check; v2 heldout used that stricter check and the original 1200ms settle. The subsequent context-isolation refinement clears previously visited frame/redirect origins between audits and does not change template matching.
