# Language and speech support

Lift checks the language of the page and nearby text before writing an accessible name or image description. It can propose a missing or incorrect `lang` attribute and mark a clearly identified foreign-language passage. It does not translate the source page. Repairs still need the runtime, axe, task and visual gates before owner approval.

## Scan a page

Use the normal [page repair workflow](fixer.md). The scanner identifies the document and individual text blocks. Short names can use reliable nearby form or navigation text when the writing system agrees. Author language scopes are kept when identification is uncertain.

Sparse pages can supply evidence through author titles, placeholders and existing alternatives. Filenames and model output do not establish the document language. Select-option lists are excluded from the prose sample. Ambiguous text remains unresolved rather than being assigned English.

Image prompts include the element's language. Generated alt text, labels and names are checked again before accepting the spec. Unknown output is withheld. Exact author copies and unchanged deterministic English names have separate provenance; filename-derived descriptions still require review. An empty alternative needs the existing decorative-image evidence.

**Known unresolved case:** an independent private review still found an English static page with no document language where both missing image alternatives and the missing language remained unrepaired. Similar local prose and form-text probes identified English, but did not reproduce that failure. The guide does not claim that this case is fixed.

## Install local detectors

Run heavy commands with `nice -n 15`, one shared heavy-job slot and one-minute machine load at most 8. Models are installed outside git and are never downloaded during a repair.

```sh
nice -n 15 bash scripts/languages-models.sh
```

The installer uses a private Python environment under `~/.cache/lift/s15-models`. Override `LIFT_LANGUAGE_PYTHON`, `LIFT_GLOTLID_MODEL` or `LIFT_LABSE_MODEL` for existing installations elsewhere. Missing or busy detectors use a labelled fallback. Missing embeddings prevent rewritten text from passing its meaning gate.

| Component | Coverage and limits | Licence |
| --- | --- | --- |
| GlotLID v4 small | Primary local detector; 2,060 labels, including undetermined/non-language labels; about 131 MB | Apache-2.0 with notices |
| CLD3 WASM | Lighter fallback and corroboration | Upstream Apache-2.0; wrapper MIT |
| franc-all | Conservative labelled fallback; bundled in the passport | MIT |
| LaBSE | Meaning-similarity signal; model card lists 109 languages; about 1.88 GB | Apache-2.0 |

GlotLID revision: `e9592e0a9bc3b6f2a946de94faaa188d1dd6f522`. LaBSE revision: `836121a0533e5664b21c7aacc5d22951f2b8b25b`.

Sources: [GlotLID](https://huggingface.co/cis-lmu/glotlid), [CLD3 wrapper](https://github.com/kwonoj/cld3-asm), [franc](https://github.com/wooorm/franc), [LaBSE](https://huggingface.co/sentence-transformers/LaBSE).

Detector confidence is a model score, not measured accuracy on every language. Mixed scripts are reported; Lift does not infer span boundaries or claim reliable romanised Hinglish detection.

## Check meaning

The multilingual gate combines numbers, currency, URLs, dates, supplied protected names, quoted names/acronyms, negation data for 27 languages, back-translation, LaBSE similarity and a scored judge. A high judge score cannot override a deterministic failure or missing embeddings. English-to-Hindi generation also keeps the earlier Hindi checks and exact-output bilingual review requirement.

Use the configured free Gemini/Gemma model with a disk cache. The approved shared local path uses `qwen2.5:3b` at `127.0.0.1:4148`, serial requests and no automatic model pulls. Set `multilingualProvider` and `multilingualModel` in the reach config. Preserve source excerpts when generation or checks fail.

```sh
nice -n 15 npm run eval:languages:meaning -- \
  --targets passages.json --provider ollama --model qwen2.5:3b \
  --offset 0 --limit 2 --out artifacts/languages-meaning
```

Local batches are limited to two passages. Cloud verification batches are limited to three. `--defer-embeddings` can cache preparation while local models are unavailable; deferred results cannot be served.

Similarity is not proof of meaning. Name extraction, negation morphology, numbers in words, condition scope, date reformatting and model truncation remain limited. Unsupported negation languages fail closed. Important wording needs bilingual review.

IndicTrans2 weights required gated access and returned HTTP 401; they were not installed and no terms were accepted. The English-to-Indic model alone cannot perform back-translation. NLLB is not used.

## Hear a page

```sh
nice -n 15 npm run hear:languages -- --url <url> --out <directory>
```

The owner report's `lift scan <url> --hear` uses Chromium's actual accessibility tree and inherited language scopes. The narrator lists installed macOS voices with `say -v '?'`, chooses an exact locale or matching language, and reports missing voices. It does not substitute an English voice. Unknown original language can withhold before audio while repaired-language after audio remains available.

This is synthesised page-text narration, not a recording of VoiceOver or NVDA. The recorded Mac had Hindi Lekha, Bengali Piya, Tamil Vani, Telugu Geeta and Arabic Majed. Marathi, Urdu and Swahili had no matching installed voice. Voice availability is machine-specific; nothing is installed automatically. Lift's diagnostic controls remain English with explicit language metadata.

## Save a preference

The [passport](passport.md) accepts a preferred BCP-47 language tag; blank uses `navigator.languages`. With sharing enabled, only the coarse language, such as `hi` from `hi-IN`, is sent as transient `lift_lang`. Sharing is off by default. Region, page content and the full preference list are not included. Browser L3 evaluations also use the coarse transient browser-language trait.

No language-specific rollout or Flagsmith admin write is automatic. There are no measured conversion counts supporting a per-language winner.

## Evaluate changes

Language thresholds live in `fixer/languages/config.json`. There are no per-site or per-language threshold overrides.

```sh
nice -n 15 npm run eval:languages -- \
  --config fixer/languages/config.json \
  --targets fixer/languages/targets.json --out artifacts/languages
```

The command prints one JSON score and retains failures. Bulk defaults disable models and OCR. Identification, document corrections, repair language and gate outcomes have separate denominators. No proposed repair means quality was not measured. This is not a compliance or bilingual-accuracy score.

To compare the full production fixer with a separate checkout or archived baseline:

```sh
nice -n 15 npm run eval:languages:regression -- \
  --baseline-root <baseline-tree-with-node_modules> --baseline-ref <commit> \
  --targets fixer/languages/regression-targets.json --out <private-directory>
```

The comparison requires at least ten completed pages. `--reuse` uses retained public responses, with document response digests checked for each engine. Models, OCR and learning are disabled equally; the other production gates stay active. Keep raw HARs and complete results outside git because they can contain publisher content or cookies.

## Stability and recorded results

The final untreated control follows a clean navigation and precedes the combined patch. There is no post-candidate control scan used to excuse findings. Any observed untreated axe change stays unstable for the evaluation, even if later samples agree. Such a result approves no operations and scores zero. `stability.observedNewAxeFindings` records observed additions separately from the introduced-violation metric, which remains unattributed on unstable pages.

| Dated observation | Evidence |
| --- | --- |
| Thirty public-page attempts across fourteen languages: 26 ID-observable pages, 25 correct confident decisions and one abstention; 25 isolated patch trials. Generation was disabled. | [Results and limits](../recordings/s15/evidence.json), [table](../recordings/s15/language-table.png) |
| A production Hindi scan fixed a missing language and an unnamed link, passed the full gate and narrated the AX text with Lekha. Arabic production rollout remained blocked for changing keyboard semantics. | [Hindi recording](../recordings/s15/hi-native.mp4), [Arabic withheld result](../recordings/s15/ar-production-blocked.png) |
| A later main-versus-branch replay completed eleven comparisons from thirteen attempts, with no repair-count drops or new branch violations. Two source failures were retained. This does not resolve the private static-page issue above. | [Comparison](../recordings/s15/review-regression.json) |
| A synthetic timed insertion plus name-removing candidate retained twenty observed additions and withheld every operation. The same name loss on a static page was counted as one new violation and blocked. The faulty candidate bypassed runtime guards to test the independent scan gate. | [Results](../recordings/s15/variability-review.json), [comparison](../recordings/s15/variability-review.png) |
| One completed Hindi prose check rejected changed negation despite LaBSE similarity 0.9365. Thirteen other languages were unmeasured after model-service failures. | [Meaning gate](../recordings/s15/meaning-gate.png), [details](../recordings/s15/evidence.json) |

Free API timeouts and service errors are retained as failures. There was no bilingual human review, language-specific conversion winner or proof of universal language coverage. Bounded scans cannot establish the absence of every future page mutation. Automated checks support owner review; they do not certify accessibility or establish outcomes for disabled people.
