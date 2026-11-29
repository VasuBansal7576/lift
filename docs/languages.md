# Language-safe repairs

Lift keeps repairs in the element's language. It does not translate the source web page. Language metadata and spoken repairs still require the existing runtime and axe/WCAG gate before traffic.

`fixer/languages/id.ts` runs **GlotLID v4 small** locally, using the pinned `cis-lmu/glotlid` revision `e9592e0a9bc3b6f2a946de94faaa188d1dd6f522` (130,969,887 bytes). Its model card reports 2,060 labels, including undetermined/non-language labels; this is finite coverage, not every possible language. It has an Apache-2.0-plus-notices licence. CLD3 WASM is the fallback (upstream Apache-2.0; wrapper MIT). If both are unavailable, conservative `franc-all` trigram identification (MIT, ~606 KB package) is explicitly labelled. Passport bundles only the latter, with no network model downloads. The language detector's confidence score is a model score, not measured correctness. Franc distances are not probabilities.

Sources: [GlotLID model and licence](https://huggingface.co/cis-lmu/glotlid), [CLD3 wrapper/API](https://github.com/kwonoj/cld3-asm), [franc](https://github.com/wooorm/franc).

## Installation and configuration

In a heavy-job slot, under the machine load budget, run `bash scripts/languages-models.sh`. It uses a private Python 3.12 environment under `~/.cache/lift/s15-models`, two CPU threads for LaBSE and one for GlotLID. It starts no service and never pulls models at repair time. Override `LIFT_LANGUAGE_PYTHON`, `LIFT_GLOTLID_MODEL` and `LIFT_LABSE_MODEL` for installed files elsewhere. Model weights are not included in git. GlotLID missing or busy means a labelled fallback; LaBSE missing or busy means no rewritten text is served. Clean up an installation by deleting only that task-owned model directory.

Tunables are in `fixer/languages/config.json`: minimum document/block/output letters, probability, class margin, fallback margin, meaning similarity, judge threshold and local detector timeout. There are no host-specific rules or per-site/per-language threshold adjustments. The old five-language lexicon configuration has been removed.

## Repairs and limitations

The scanner retains a document sample and independently identifies text blocks. High-confidence disagreement repairs a wrong `html[lang]`, as well as a missing declaration. Clear foreign passages receive their own `lang`. A short or ambiguous passage is reported for owner review. Mixed scripts are reported, including Latin product names in Indic prose; Lift does not guess span boundaries or claim reliable romanised Hinglish detection. Author-declared language scopes are retained when identification is uncertain.

Each image gets its own target language in the multimodal prompt. The local vision prompt also includes the target language and its cache key includes it. Composition does not append English words such as “home” to non-English names. Every nonempty alt, accessible name, label and title is checked again before accepting the final spec, including OCR and deterministic fallbacks. A model caption in English on a Hindi/Arabic element is rejected. Short literal copies of author text can be accepted with compatible scripts; these are distinguished from independently verified generated text. An uncertain generated output is not served. Decorative alternatives remain empty only under existing decorative evidence rules.

The quality gate uses Unicode word segmentation for languages without spaces. It cannot prove visual accuracy or diagnose all hallucinations. Unrepaired images and controls remain explicit in `pending`.

## Meaning gate

`fixer/languages/meaning-gate.ts` combines exact numeric tokens (including Unicode decimal digits), currency symbols/ISO codes, URLs, numeric dates and localised Gregorian month names; supplied names/dates plus quoted names/acronyms; negation lexicons for 27 languages; a blind back-translation into the source language; LaBSE source/output cosine similarity; and a scored judge. A judge score of 5 cannot override a deterministic failure or missing embeddings. English→Hindi generation also runs the earlier deterministic Hindi gate, retaining its instruction-verb, number-word and other stricter checks alongside the multilingual gate.

LaBSE is Apache-2.0; its [model card](https://huggingface.co/sentence-transformers/LaBSE) reports 109 languages. The pinned revision is `836121a0533e5664b21c7aacc5d22951f2b8b25b`; weights are ~1.88 GB. Cosine similarity is a signal, not semantic proof. LaBSE truncates long inputs to its token budget. Negation morphology, uncased-script names, date reformatting, number words, condition attachment and scope remain imperfect. Exact protected names from an owner are stronger than automatic acronym/quoted-name extraction. Unsupported negation languages fail closed. These limits require bilingual review for higher-risk text. Existing exact-output Hindi review remains required for publishing.

`LanguageGenerator` uses the configured free Gemini/Gemma model with bounded calls and a disk cache. Easy-read preserves the detected source language by default; `preferredLanguage` in reach config selects the user's requested language. The runtime receives each variant's language instead of unconditionally labelling easy-read English. `multilingualModel` configures the model. No paid fallback is used. Local qwen/moondream remain available for their existing tasks; English-only captions are withheld on other-language pages.

IndicTrans2 En-Indic 200M is [MIT but gated](https://huggingface.co/ai4bharat/indictrans2-en-indic-dist-200M); downloading the weight returned HTTP 401 without accepting Hugging Face terms. It was not installed. Also, En→Indic is one direction; back-translation requires an Indic→English model. NLLB is not used.

## Hear your page and preferences

`npm run hear:languages -- --url <url> --out <directory>` produces one local narration file per passage, plus evidence. The production `lift scan <url> --hear` owner report now uses the real Chromium AX tree and inherited language scopes, selecting a matching voice per segment. Unknown original language can withhold before audio while correctly repaired after audio remains available. Unnamed controls use explicitly English role diagnostics; punctuation and empty text nodes are omitted. `hearPageBlocks` in `voices.ts` also supports passage narration. It enumerates `say -v '?'`, matches exact locale then language, and reports no voice when absent. It never substitutes an English voice. Audio is synthesised page-text narration, not a recording of VoiceOver/NVDA. A voice inventory is machine-specific; no voice is installed automatically.

The passport's preferred-language field takes a BCP-47 tag; blank uses `navigator.languages`. Only its coarse language (e.g. `hi`) is sent as `lift_lang`, with transient evaluation and sharing disabled by default. Region, full preference list, page content and identity are not included. L3 browser evaluations also attach the transient browser language trait. No Flagsmith admin writes or language-specific rollout is automatic. There are no conversion counts by language in the current data, so there is no justified “per-language winner” claim.

## Reproduce evaluation

```sh
npm run eval:languages -- --config fixer/languages/config.json --targets fixer/languages/targets.json --out artifacts/languages
```

Run in a heavy slot with `nice -n 15`; one browser, sequential contexts, each closed in `finally`. `--fixer-config` sets ordinary fixer configuration; `--generate` enables bounded model calls; `--cache` chooses the disk cache; `--record` records real browser activity; `--audio` generates native voice files. Bulk evaluation defaults to no model/OCR calls and only language/alt/label repairs. It prints one JSON score object; failures stay in `results.json`. Denominators for identification, actual lang corrections, repair language and gates are separate. When no repair is proposed, repair quality is “not measured”, never a successful translation. Declared-language counterfactuals are clearly labelled and never counted as original defects. The score combines ID and no-new-axe, not compliance or bilingual semantic accuracy. Source sites are not changed.

For native easy-read on the approved shared local text model, set reach config `multilingualProvider` to `ollama` and `multilingualModel` to `qwen2.5:3b`. That path uses only `127.0.0.1:4148`, confirms the installed model digest, never pulls, limits inference to two threads and fails on unfinished JSON. Cached values include the provider and installed digest in their identity. Native local image captions can use moondream followed by a qwen translation; the translated caption needs the same language and meaning gates. Image/text/cloud inference calls share a ceiling of 20 per writer invocation. This is conservative automation, not a human-verified translation.

The dedicated prose command accepts exact excerpts with source URLs:

```sh
npm run eval:languages:meaning -- --targets passages.json --provider ollama --model qwen2.5:3b --offset 0 --limit 2 --out artifacts/languages-meaning
```

Local prose batches are limited to two passages; cloud verification batches to three. `--defer-embeddings` can prepare/cache cloud outputs while large local models are reserved for another stream; deferred results are never eligible to serve. Retained timeouts/503s and skipped passages are explicit. Do not treat them as successful evaluations. The browser L3 summary endpoint uses the same meaning gate, keeps source excerpts on failure, and sets native text language separately from English diagnostic text. Lift's own control chrome is currently English with explicit English metadata; it does not claim a fully translated UI.

## Observed S15 results

[Committed proof and limits](../recordings/s15/README.md): 30 public-page attempts in 14 languages, 26 ID-observable pages, 25 correct confident decisions and one abstention. Twenty-five isolated patch trials completed; seven had new axe findings and remained blocked. Bulk generation was disabled, so these are native literal-copy repairs, not successful model translations. A later production Hindi scan fixed an actual missing document language and a Hindi link name with zero new violations. The production Arabic scan withheld rollout for changing keyboard semantics despite the earlier isolated language/axe pass.

The final native prose protocol completed one Hindi meaning check and rejected it for changed negation; thirteen other languages were unmeasured after the shared model service failed. Earlier protocol failures, free API timeouts/503s, and the real LaBSE contrastive probe are retained. The synthetic two-pair probe is not real-page translation evidence. No bilingual review, language-specific conversion winner or claim of universal language coverage is made.


## Main-versus-branch regression audit

The [PR #25 review report](../recordings/s15/review-regression.md) compares the production engines against main `ba96bb7` on identical retained public HTTP responses. Eleven comparisons completed from 13 attempts: zero drops in gated repairs, zero new branch axe violations, eight missing document languages fixed. Main passed ten gates; the branch passed eleven. Models/OCR were disabled equally; other production gates remained active. Two source failures remain explicit.

`npm run eval:languages:regression -- --baseline-root <separate-main-tree> --baseline-ref ba96bb7 --targets fixer/languages/regression-targets.json --out <private-directory>` prints one JSON score and requires at least ten complete comparisons. Acquire the heavy-job slot, use `nice -n 15` and keep raw HARs/results outside git. See the report for baseline setup and `--reuse`. This evaluates deterministic repair retention, not generated-caption correctness or universal language accuracy.

Sparse-page ID uses author control text when prose is insufficient, excluding select-option enumerations. Short elements can use reliable navigation/form language with compatible scripts. Exact unchanged English deterministic rules retain their existing provenance without approving uncertain model output. In-document axe comparisons use actual node identity plus rule, without adding marker attributes; across documents they retain the conservative selector comparison. Genuine new rules and replacement nodes still fail the gate.


## Untreated variability follow-up

[PR #25 gate explanation and regression proof](../recordings/s15/variability-review.md) documents the control order and the distinction between observed and attributed axe additions. Any observed untreated axe change now remains unstable for the whole evaluation, even after later convergence. Such pages approve no operations and score zero. `stability.observedNewAxeFindings` retains raw final-control-to-candidate additions; the existing introduced-violation metric remains unattributed on unstable pages. No post-candidate control scan is used to excuse a candidate finding.
