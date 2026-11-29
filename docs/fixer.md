# Lift any-URL fixer (S2)

The new CLI loads the supplied URL directly in a fresh Chromium context. It reuses `runtime/runtime.js`, the shared declarative parser/guards, the existing edge Worker, and the orchestrator's Flagsmith HTTP client. It does not call the checkout-specific `openCheckout` helper or add host-specific repairs.

```sh
npm ci
# Run one browser job at a time on the shared Mac; wait when 1-minute load >8.
nice -n 15 npm run scan -- https://example.org/path --out artifacts/site
# Equivalent checkout CLI: ./lift scan https://example.org/path
# npm link exposes the same command as lift scan
nice -n 15 npm run eval:fixer -- --config fixer/config.json --targets docs/evidence/s2/targets.txt
npm run lift -- report artifacts/site/result.json --port 4140 --rollout 10
npm run lift -- edge artifacts/site/result.json --out artifacts/worker --port 4141
# Run the generated local-only Wrangler commands in artifacts/worker/README.txt.
# Approve in the report, then export while that exact approval remains active:
npm run lift -- export artifacts/site/result.json --repo /path/to/site-repo --file index.html --out artifacts/export
# Review source.patch / plain-html.diff / PR.md; git apply --check before applying.
```

`npm run scan` without a URL and `npm run scan:fixture` retain the original catalog-based static scanner; supplying a URL selects the new auditor. `npm run lift -- scan ...` also works. Scans create `result.json`, validated `spec.json`, `config.json`, before/after PNGs, a screenshot difference image, accessibility-tree text, a continuous WebM recording, and a static `report.html`. Every report is per URL; no public scan index is published.

## Repairs and evidence

Axe runs before and after; findings are grouped by WCAG rule/node and overlapping barrier groups. Additional heuristics flag small targets, possible keyboard traps, missing focus indications, CSS hover-only navigation, autoplay, and fast-animation risks. These heuristic findings require review: target spacing exceptions, alternative focus indicators, flash luminance/area, and keyboard escape paths are not conclusively measured.

Focus CSS is generated only for an observed missing-focus finding. A proposed single outline colour must contrast with both the control and its surrounding solid surface; otherwise the report leaves a source repair pending. Existing visible focus styles are retained.

Common-error operations have priority over optional focus/target enhancements within the existing **50-operation runtime limit**. Missing language can use explicit metadata or a conservative function-word vote with owner review. Names come from author metadata, visible context, semantic icon names, link destinations and field identifiers. Decorative empty alt requires an explicit presentational role or a tiny named spacer with no link or caption; thin dimensions alone are insufficient. Caption/context/filename candidates must pass descriptive-noun and generic-word checks. Hashes, numbers, image IDs, banner/hero/icon/teaser and version names remain UNFIXED and are labelled needs description. Functional linked images may use their destination purpose. Filename/context candidates remain unverified even when they contain descriptive words, are shown for owner review, and earn no axe-reduction reward. An optional local Tesseract fallback reads high-confidence text only from small functional image links, uses one thread at at most2images/second, and never guesses photo/object descriptions. Missing Tesseract simply leaves those images for the model/owner. OCR sources and samples are separate from model/filename sources. The writer batches actual rendered image crops into a few multimodal requests; every returned image ID maps back to a supplied crop. `altQuality` separately reports source counts/samples, images needing description, and semantic-unfixed counts; axe passing is not a quality assertion. Sources are recorded separately in `patchEvidence`, never inserted as executable instructions. The report groups residual axe findings by why no validated repair succeeded.

Contrast repair mixes the foreground toward black or white, retaining hue ordering, against a known solid background. Transparent/image backgrounds remain for review. Typed CSS permits a positional path of bounded positive integers for elements without unique IDs/classes. This emits only `:root > :nth-child(N)` chains and the existing allowlisted declarations/states, with an optional typed priority boolean only for foreground colour so an inline low-contrast colour can be repaired; it accepts no arbitrary selectors or CSS text. Actual matched hosts, names, geometry and contrast still pass existing runtime guards. Input naming and root language have narrow metadata-only exceptions. Generated specs are fenced to the audited path and query; the configured origin remains reusable for local Worker previews.

Each candidate runs through the shared parser and real browser runtime. The combined deliverable is applied atomically on a fresh load. New axe node/rule violations, task regressions, excessive screenshot change, unstable baselines or runtime rejection block approval. Screenshots measure viewport pixel differences, not a complete visual design review. Audit contexts bypass CSP to measure repair potential; the Worker independently honours CSP and may fail open, so scan success alone does not guarantee edge application.

## Tasks and recordings

Keyboard probe: identify every control visited within the configured Tab budget, without activating controls or submitting a form. Assistive-tech simulation: locate a heading/main landmark and identify exposed links/buttons/text controls using Chromium's real CDP accessibility tree. Keyboard announcement captions use that tree too. Neither probe is NVDA/JAWS/VoiceOver, a disabled tester, checkout completion or compliance certification. No exposed/visited controls yields `not_applicable`, not a fabricated success. Original and patched phases are recorded continuously with labelled recorder captions; no page content or outcomes are fabricated.

## Model and free quota policy

Read `GEMINI_API_KEY` from `~/.config/lift/lift.env` each command. The default tunable model is `gemma-4-26b-a4b-it`; the models API listed it for this key, but generation currently returns HTTP503 for both Gemma4 models tested. The latest proof therefore falls through to the local provider and explicitly labelled rules. Earlier Flash-Lite proof successfully described real rendered images; availability and quota remain external limits. Gemini 2.5 Flash and Flash-Lite were exercised for earlier proof, then removed as defaults when the shared quota was exhausted. S2 never calls the reserved 3.1 model. [Google's pricing page](https://ai.google.dev/gemini-api/docs/pricing) and the key's actual HTTP responses are the references; availability does not guarantee remaining free quota.

Every generation request checks a disk cache keyed by model, prompt and image/context content under `~/Desktop/lift-ops/llm-cache/s2/` (override with `LIFT_S2_LLM_CACHE`). Responses must pass local JSON schemas before caching or use. There are no blind retries. HTTP 429 or503 stops further cloud calls for that page and continues through the configured local/rule providers; no paid fallback is selected. `gemini.model`, `maxCalls`, `imagesPerBatch`, prompts, token/time budgets, rules and thresholds live in `fixer/config.json`. Page text is untrusted data, not model instructions. Human review of descriptive accuracy remains necessary. The small local Moondream model primarily produces English captions; multilingual description quality remains a limitation.

## Local vision without cloud quota

The `VisionProvider` interface has a loopback-only Ollama implementation. The default `vision.order` is Gemini → local → rules → needs description; reordering those tunables changes which successful provider wins. `rules.alt:false` disables all generated alt repairs. `vision.local.enabled:false` keeps scans working when no local model is wanted. The CLI never starts a server, downloads weights, or silently selects a cloud model.

```sh
brew install ollama
# One owned server/model on the shared machine. Check uptime and memory_pressure -Q first.
OLLAMA_HOST=127.0.0.1:4148 OLLAMA_MODELS="$HOME/.cache/lift/ollama-s2" OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_NO_CLOUD=1 nice -n 15 ollama serve
# In a second terminal, once only:
OLLAMA_HOST=127.0.0.1:4148 OLLAMA_MODELS="$HOME/.cache/lift/ollama-s2" nice -n 15 ollama pull moondream
nice -n 15 npm run lift -- vision-samples --targets docs/evidence/s2/targets.txt --count 10 --out artifacts/vision-review
# Recompose and compare the exact same crops, retaining missing context as an explicit failure:
nice -n 15 npm run lift -- vision-samples --targets docs/evidence/s2/targets.txt --count 10 --reuse artifacts/vision-review --out artifacts/vision-composed
# After all runs: stop the serve process you own (Ctrl-C in its terminal).
```

Moondream is approximately1.7GB on disk. All image requests are serial; the model is restricted to two threads, a bounded context and load ceiling. Installed model digest, actual rendered-image SHA256, prompt and generation options identify the disk cache. Rejected model responses are cached too. Missing model/server, timeout or rejected captions leave rule fallbacks and needs-description counts visible. The server binds only to loopback; no cloud Ollama model is accepted.

`captureImage` scrolls lazy images into view, waits for decoding, and rejects unloaded, tiny placeholder and uniform crops. Caption gates reject empty/generic, uncertain, markup, over125characters, token-budget exhaustion and contradictions of high-confidence OCR when claiming text or omitting a negation/warning. Link captions include their destination purpose. The canonical short Moondream prompt and generation-level sentence stop avoid truncating a longer description after generation. Prompts, model ID, endpoint, token budget, stop sequences, generic vocabulary and thresholds are all tunable in the same JSON.

The ten-image quality gallery shows the same actual crops with before/after composed alt and chosen provenance. Composition removes image/caption boilerplate, picks a link purpose from visible headline text or a cleaned destination title, names logos by brand and home purpose, and combines product titles with short useful visual detail. Same-link duplicates can be empty alt only when their complete meaningful caption is already present in that link. Generic shape/background-only captions stay unfixed. Captions are one sentence without trailing period noise, with a125-character cap. Passing these automatic gates does **not** establish factual accuracy: the reviewed sample includes a wrong lettering colour and underspecific descriptions. The original raw-caption gallery preserves those errors; the composition gallery shows the chosen concise alt. Errors remain visible for owner review; there is no automated guarantee against visual hallucinations. Captions are labelled `model (local)` separately from cloud model, OCR, caption, filename, context and decorative sources. Photos with no accepted description remain semantically unfixed.

References: [Ollama image generation API](https://docs.ollama.com/api/generate), [installed-model digests](https://docs.ollama.com/api/tags), [local-only and binding settings](https://docs.ollama.com/faq), [Moondream model](https://ollama.com/library/moondream).

## Owner controls and operation

The owner server binds to loopback, validates Host and Origin, uses a per-process CSRF token and never sends admin credentials to the page. It manages only a dedicated `lift_s2_*` flag with a matching ownership marker/spec, created at 0% treatment. Both Cloud v2 feature-version updates and OSS were verified; it reads the allocation back before reporting success. Cloud is chosen when keys exist; `LIFT_S2_FLAGSMITH_BACKEND=selfhost` explicitly selects the shared OSS keys.

Approve re-runs the live runtime/axe/visual/task gate before rollout. Undo sets treatment to zero. Allocation read-back is the admin state; public Flagsmith evaluation can lag behind it (the recorded Cloud probe observed initial control, then treatment after one15-second polling wait). Worker requests keep the original page until public assignment changes. A local watchdog repeats the live check and attempts rollback on regression or monitor failure; the report polls its status. **The process must remain running**. Shutdown retains the last Flagsmith allocation, and network outages can prevent the rollback API call. The existing Worker separately fail-opens to original bytes on evaluation/spec/CSP/injection failures. Undo changes the next navigation; it does not retroactively restore an already-open document. No public deployment is performed.

Source export requires an active exact URL/spec approval receipt. It produces a native static HTML patch/diff plus a draft PR body, Shopify Liquid/assets, WordPress plugin-style assets, and plain module assets. Runtime snippets preserve the sanitizer; native source changes require staging review and do not retain dynamic guards. No remote source PR is silently published. The local demo's exported patch was checked, applied, and committed on a review branch.

## Evaluation

`eval:fixer` prints one score JSON (npm itself prints its script banner; call `npx tsx fixer/cli.ts eval` for JSON-only stdout). Metrics include before/after rule counts, newly introduced node/rule failures, task completion, patch count, screenshot change, model calls and an explicitly **unmeasured Worker CPU estimate**. The score rewards reduction after subtracting unverified filename/context alts and rewards task completion, penalises new violations and visual change, and gives failed scans a negative score. It is an optimization objective, not a compliance percentage. Browser work is sequential. Robots denial, non-successful HTML, origin challenges and navigation failures are reported as failed scans.

The read-only audit blocks all non-GET/HEAD requests, including analytics, which can change application behaviour. Robots rules and crawl delay are checked for navigations; per-origin document requests are throttled. Private network targets are refused; `allowLocal:true` enables only loopback demo targets. DNS is checked, but this CLI is a developer tool, not a hardened hosted multi-tenant SSRF boundary. Login walls, closed shadow roots, cross-origin frames, complex widgets, missing semantic evidence, guard limits and the operation budget can leave residual findings. Fix coverage and human validation remain visible; Lift never certifies full compliance.

## Accessibility statement drafts (H2)

`npm run statement -- --result <L1 result.json> [--out dir] [--law eaa|ada|rpwd|all]` writes an owner-editable draft in Markdown and HTML for each legal variant (EU EAA, US ADA, India RPwD Act 2016). The draft is built only from the recorded scan: the URL, scan date and time in UTC, axe findings before and after, the safety-gate outcome, the number of repairs, keyboard and accessibility-tree simulation results, residual reasons and the configuration ID. Placeholders such as `[ORGANISATION NAME]` and `[ACCESSIBILITY CONTACT EMAIL]` must be completed by the owner.

The status line is data-driven: "Partially meets; N known issues", "Not yet repaired" when the gate blocked repairs, "No known automated issues in this scan" when nothing remains, or "Status not determined" when the scan is unstable or undated. Every output passes a claim neutraliser that replaces "fully compliant", "100%" and "certified" (and similar spellings) with a marker, so no statement claims compliance or conformance. The legal notes are informational and not legal advice. The owner report has a "Download your accessibility statement" section with the same drafts.
