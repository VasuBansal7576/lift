# PR #25 regression review — 29 November 2026

The production differential harness compared **11 public pages**, from 13 attempts, against **main `ba96bb7`**. All 11 branch candidates passed the full configured gate; main passed 10. There were **zero repair-count regressions and zero new branch axe violations**. All eight confident pages missing document language had `html-has-lang` removed. This is a dated comparison on these responses, not a universal safety or compliance claim.

[Comparison screenshot](review-comparison.png) · [compact source-identified results](review-regression.json) · [synthetic sparse-form production comparison](review-sparse-form.png) · [media secret scan](review-secret-scan.json).

## Public-page table

Counts are main → branch, **after gating**. Labels count `aria-label` operations, alts count nonempty alt operations; operations include language and other deterministic repairs. WAI BAD is a deliberately inaccessible public demonstration, not a production service. Mixed Indian pages are ISRO, Hindwi and Hindi Samay; each retained source contains Latin and Devanagari text. The current example.com response itself contains several translations, so its document-language detector correctly abstained; this source is labelled multilingual rather than scored as confidently English.

| Public source | Labels | Alts | Operations | Document lang | Gate |
| --- | ---: | ---: | ---: | --- | --- |
| [berkshirehathaway.com/](https://www.berkshirehathaway.com/) | 0 → 0 | 0 → 0 | 1 → 1 | missing → en | pass → pass |
| [example.com/](https://example.com/) | 0 → 0 | 0 → 0 | 0 → 0 | en → en | pass → pass |
| [iana.org/help/example-domains](https://www.iana.org/help/example-domains) | 0 → 0 | 0 → 0 | 2 → 3 | missing → en | pass → pass |
| [w3.org/WAI/demos/bad/before/home.html](https://www.w3.org/WAI/demos/bad/before/home.html) | 4 → 4 | 1 → 1 | 8 → 8 | missing → en-Latn | pass → pass |
| [w3.org/WAI/demos/bad/before/survey.html](https://www.w3.org/WAI/demos/bad/before/survey.html) | 8 → 8 | 1 → 1 | 10 → 10 | missing → en | pass → pass |
| [w3.org/WAI/demos/bad/before/tickets.html](https://www.w3.org/WAI/demos/bad/before/tickets.html) | 1 → 1 | 3 → 3 | 13 → 13 | missing → en | pass → pass |
| [w3.org/WAI/demos/bad/before/news.html](https://www.w3.org/WAI/demos/bad/before/news.html) | 1 → 1 | 1 → 1 | 3 → 3 | missing → en-Latn | pass → pass |
| [isro.gov.in/](https://www.isro.gov.in/) | 0 → 0 | 0 → 0 | 4 → 4 | en → en | pass → pass |
| [hindwi.org/](https://www.hindwi.org/) | 0 → 5 | 0 → 5 | 0 → 45 | hi → hi | blocked → pass |
| [hindisamay.com/](https://www.hindisamay.com/) | 1 → 1 | 0 → 0 | 23 → 23 | missing → hi-Deva | pass → pass |
| [iana.org/domains/reserved](https://www.iana.org/domains/reserved) | 0 → 0 | 0 → 0 | 1 → 1 | missing → en | pass → pass |

CERN failed at source fetch; GNU returned HTTP 429. Both failures remain in the denominator of 13 attempts, without another request or invented result. The paired run finished **18:41 IST**; row timestamps and SHA-256 identities are in the JSON. The same captured HTTP responses, including scripts, were replayed to both real production engines. Document response digests were verified for each navigation. Source sites were never changed. Models, OCR and fingerprint learning were disabled equally; other production gates, including visual and keyboard checks, remained active.

## Regression causes and fixes

- Sparse forms: document identification now supplements insufficient visible prose with author titles, placeholders and alternatives. It excludes select-option enumerations from the prose sample. Detection thresholds remain unchanged.
- Mixed navigation: uncertain short names can use reliable nearby author navigation/form language when the scripts agree. Exact unchanged deterministic English rules retain their existing provenance; this exception cannot authorise an English model response for Hindi, Arabic or unknown scope. Required name-language pairs get operation-budget priority over unrelated passage metadata.
- Axe comparison: adding `lang` can change axe's chosen selector without changing the failing DOM node. Within the same document, the gate now compares actual node identity plus rule, held in a WeakMap without markup attributes. New rules and replacement nodes still count as new violations; across documents the conservative selector fallback remains. Document identity comes from Node, so ordinary insecure HTTP pages do not require browser `crypto.randomUUID`.
- Live rotation: the ISRO recheck exposed a rotating carousel replacing the node being audited. The generic capture helper now includes `.carousel` in its existing pause-API handling. Both untreated and candidate captures receive the same handling. No hostname condition, source timer freeze or gate threshold relaxation was added.

The separate **synthetic static form**, run through both production engines at **18:27 IST**, retained **10 labels and two image alternatives**, and both candidates passed with zero new violations. Main left its missing language; the branch added `en` and removed `html-has-lang`. Filename-derived image names remain unverified owner-review evidence, not visually verified descriptions.

## Verification and reproduction

Full post-rebase unit suite at **18:41:50 IST**: **976 passed, 10 skipped, 103 files** (81.13 seconds). This includes Chromium regressions for sparse English forms, bilingual navigation, script handling, changed axe selectors, real new violations/replacement nodes and insecure HTTP. Typecheck passed. The initial sparse-form failure, live-site failures and HTTP error are retained privately alongside the final output.

Create a separate baseline tree from the exact reviewed main, then link the same installed dependencies:

```sh
BASELINE=/absolute/private/baseline-ba96bb7
mkdir -p "$BASELINE"
git archive ba96bb7 | tar -x -C "$BASELINE"
ln -s "$PWD/node_modules" "$BASELINE/node_modules"
nice -n 15 npm run eval:languages:regression --   --baseline-root "$BASELINE" --baseline-ref ba96bb7   --targets fixer/languages/regression-targets.json --out /absolute/private/review-results
```

Acquire a shared heavy-job slot and respect the load limit first. The command prints one JSON score, fails on count/gate/new-violation/language regressions and requires at least ten completed comparisons by default. `--reuse` replays private retained responses, avoiding new publisher requests. Keep HARs and complete result files outside git: they may contain publisher content or cookies. `fixer/languages/config.json` remains the single language threshold configuration; no thresholds were tuned for these sites. The JSON source digest pins the evaluated core files and the harness refuses mid-run source changes.

This review does not expand the earlier model-generation or bilingual-review evidence. Free model service failures, missing native voices, blocked Arabic production rollout and unavailable IndicTrans2 remain documented in [the original evidence](README.md). The private unseen sites are unknown to this stream and require the orchestrator's independent re-evaluation. No deployment, merge, Flagsmith admin write or visitor traffic occurred.
