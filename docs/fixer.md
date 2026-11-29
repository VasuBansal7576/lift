# Page repairs and evaluation

The CLI loads the supplied URL directly in a fresh Chromium context. It reuses `runtime/runtime.js`, the shared declarative parser/guards, the existing edge Worker, and the shared Flagsmith HTTP client. It does not call the checkout-specific `openCheckout` helper or add host-specific repairs.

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

`npm run scan` without a URL and `npm run scan:fixture` retain the original catalog-based static scanner; supplying a URL selects the new auditor. `npm run lift -- scan ...` also works. Scans create `result.json`, validated `spec.json`, `config.json`, before/after PNGs, a screenshot difference image, accessibility-tree text, a continuous WebM recording, and a static `report.html`.

Every report is per URL; no public scan index is published.

## Repairs and evidence

Axe runs before and after; findings are grouped by WCAG rule/node and overlapping barrier groups. Additional heuristics flag small targets, possible keyboard traps, missing focus indications, CSS hover-only navigation, autoplay, and fast-animation risks. These heuristic findings require review: target spacing exceptions, alternative focus indicators, flash luminance/area, and keyboard escape paths are not conclusively measured.

Focus CSS is generated only for an observed missing-focus finding. A proposed single outline colour must contrast with both the control and its surrounding solid surface; otherwise the report leaves a source repair pending. Existing visible focus styles are retained.

Common-error operations have priority over optional focus/target enhancements within the existing **50-operation runtime limit**. Missing language can use explicit metadata or a conservative function-word vote with owner review. Names come from author metadata, visible context, semantic icon names, link destinations and field identifiers.

Decorative empty alt requires an explicit presentational role or a tiny named spacer with no link or caption; thin dimensions alone are insufficient. Caption/context/filename candidates must pass descriptive-noun and generic-word checks. Hashes, numbers, image IDs, banner/hero/icon/teaser and version names remain UNFIXED and are labelled needs description. Functional linked images may use their destination purpose.

Filename/context candidates remain unverified even when they contain descriptive words, are shown for owner review, and earn no axe-reduction reward. An optional local Tesseract fallback reads high-confidence text only from small functional image links, uses one thread at at most2 images/second, and never guesses photo/object descriptions. Missing Tesseract simply leaves those images for the model/owner.

OCR sources and samples are separate from model/filename sources. The writer batches actual rendered image crops into a few multimodal requests; every returned image ID maps back to a supplied crop. `altQuality` separately reports source counts/samples, images needing description, and semantic-unfixed counts; axe passing is not a quality assertion.

Sources are recorded separately in `patchEvidence`, never inserted as executable instructions. The report groups residual axe findings by why no validated repair succeeded.

Contrast repair mixes the foreground toward black or white, retaining hue ordering, against a known solid background. Transparent/image backgrounds remain for review. Typed CSS permits a positional path of bounded positive integers for elements without unique IDs/classes.

This emits only `:root > :nth-child(N)` chains and the existing allowlisted declarations/states, with an optional typed priority boolean only for foreground colour so an inline low-contrast colour can be repaired; it accepts no arbitrary selectors or CSS text. Actual matched hosts, names, geometry and contrast still pass existing runtime guards. Input naming and root language have narrow metadata-only exceptions.

Generated specs are fenced to the audited path and query; the configured origin remains reusable for local Worker previews.

Each candidate runs through the shared parser and real browser runtime. The combined deliverable is applied atomically on a fresh load. New axe node/rule violations, task regressions, excessive screenshot change, unstable baselines or runtime rejection block approval. Screenshots measure viewport pixel differences, not a complete visual design review.

Audit contexts bypass CSP to measure repair potential; the Worker independently honours CSP and may fail open, so scan success alone does not guarantee edge application.

## Tasks and recordings

Keyboard probe: identify every control visited within the configured Tab budget, without activating controls or submitting a form. Assistive-tech simulation: locate a heading/main landmark and identify exposed links/buttons/text controls using Chromium's real CDP accessibility tree. Keyboard announcement captions use that tree too.

Neither probe is NVDA/JAWS/VoiceOver, a disabled tester, checkout completion or compliance certification. No exposed/visited controls yields `not_applicable`, not a fabricated success. Original and patched phases are recorded continuously with labelled recorder captions; no page content or outcomes are fabricated.

## Model and free quota policy

Read `GEMINI_API_KEY` from `~/.config/lift/lift.env` each command. The default tunable model is `gemma-4-26b-a4b-it`; the models API listed it for this key, but generation currently returns HTTP 503 for both Gemma4 models tested. The latest proof therefore falls through to the local provider and explicitly labelled rules.

Earlier Flash-Lite proof successfully described real rendered images; availability and quota remain external limits. Gemini 2.5 Flash and Flash-Lite were exercised for earlier proof, then removed as defaults when the shared quota was exhausted.

The repair path does not call the reserved 3.1 model. [Google's pricing page](https://ai.google.dev/gemini-api/docs/pricing) and the key's actual HTTP responses are the references; availability does not guarantee remaining free quota.

Every generation request checks a disk cache keyed by model, prompt and image/context content in the configured private cache (`LIFT_S2_LLM_CACHE` overrides its location). Responses must pass local JSON schemas before caching or use. There are no blind retries.

HTTP 429 or503 stops further cloud calls for that page and continues through the configured local/rule providers; no paid fallback is selected. `gemini.model`, `maxCalls`, `imagesPerBatch`, prompts, token/time budgets, rules and thresholds live in `fixer/config.json`. Page text is untrusted data, not model instructions. Human review of descriptive accuracy remains necessary.

The small local Moondream model primarily produces English captions; multilingual description quality remains a limitation.

## Local vision without cloud quota

The `VisionProvider` interface has a loopback-only Ollama implementation. The default `vision.order` is Gemini → local → rules → needs description; reordering those tunables changes which successful provider wins. `rules.alt:false` disables all generated alt repairs. `vision.local.enabled:false` keeps scans working when no local model is wanted.

The CLI never starts a server, downloads weights, or silently selects a cloud model.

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

Moondream is approximately1.7GB on disk. All image requests are serial; the model is restricted to two threads, a bounded context and load ceiling. Installed model digest, actual rendered-image SHA256, prompt and generation options identify the disk cache. Rejected model responses are cached too. Missing model/server, timeout or rejected captions leave rule fallbacks and needs-description counts visible.

The server binds only to loopback; no cloud Ollama model is accepted.

`captureImage` scrolls lazy images into view, waits for decoding, and rejects unloaded, tiny placeholder and uniform crops. Caption gates reject empty/generic, uncertain, markup, over125 characters, token-budget exhaustion and contradictions of high-confidence OCR when claiming text or omitting a negation/warning. Link captions include their destination purpose.

The canonical short Moondream prompt and generation-level sentence stop avoid truncating a longer description after generation. Prompts, model ID, endpoint, token budget, stop sequences, generic vocabulary and thresholds are all tunable in the same JSON.

The ten-image quality gallery shows the same actual crops with before/after composed alt and chosen provenance. Composition removes image/caption boilerplate, picks a link purpose from visible headline text or a cleaned destination title, names logos by brand and home purpose, and combines product titles with short useful visual detail.

Same-link duplicates can be empty alt only when their complete meaningful caption is already present in that link. Generic shape/background-only captions stay unfixed. Captions are one sentence without trailing period noise, with a125-character cap. Passing these automatic gates does **not** establish factual accuracy: the reviewed sample includes a wrong lettering colour and underspecific descriptions.

The original raw-caption gallery preserves those errors; the composition gallery shows the chosen concise alt. Errors remain visible for owner review; there is no automated guarantee against visual hallucinations. Captions are labelled `model (local)` separately from cloud model, OCR, caption, filename, context and decorative sources. Photos with no accepted description remain semantically unfixed.

References: [Ollama image generation API](https://docs.ollama.com/api/generate), [installed-model digests](https://docs.ollama.com/api/tags), [local-only and binding settings](https://docs.ollama.com/faq), [Moondream model](https://ollama.com/library/moondream).

## Owner controls and operation

The owner server binds to loopback, validates Host and Origin, uses a per-process CSRF token and never sends admin credentials to the page. It manages only a dedicated `lift_s2_*` flag with a matching ownership marker/spec, created at 0% treatment. Both Cloud v2 feature-version updates and OSS were verified; it reads the allocation back before reporting success.

Cloud is chosen when keys exist; `LIFT_S2_FLAGSMITH_BACKEND=selfhost` explicitly selects the shared OSS keys.

Approve re-runs the live runtime/axe/visual/task gate before rollout. Undo sets treatment to zero. Allocation read-back is the admin state; public Flagsmith evaluation can lag behind it (the recorded Cloud probe observed initial control, then treatment after one15-second polling wait). Worker requests keep the original page until public assignment changes.

A local watchdog repeats the live check and attempts rollback on regression or monitor failure; the report polls its status. **The process must remain running**. Shutdown retains the last Flagsmith allocation, and network outages can prevent the rollback API call. The existing Worker separately fail-opens to original bytes on evaluation/spec/CSP/injection failures.

Undo changes the next navigation; it does not retroactively restore an already-open document. No public deployment is performed.

Source export requires an active exact URL/spec approval receipt. It produces a native static HTML patch/diff plus a draft PR body, Shopify Liquid/assets, WordPress plugin-style assets, and plain module assets. Runtime snippets preserve the sanitizer; native source changes require staging review and do not retain dynamic guards. No remote source PR is silently published.

The local demo's exported patch was checked, applied, and committed on a review branch.

## Evaluation

`eval:fixer` prints one score JSON (npm itself prints its script banner; call `npx tsx fixer/cli.ts eval` for JSON-only stdout). Metrics include before/after rule counts, newly introduced node/rule failures, task completion, patch count, screenshot change, model calls and an explicitly **unmeasured Worker CPU estimate**.

The score rewards reduction after subtracting unverified filename/context alts and rewards task completion, penalises new violations and visual change, and gives failed scans a negative score. It is an optimization objective, not a compliance percentage. Browser work is sequential. Robots denial, non-successful HTML, origin challenges and navigation failures are reported as failed scans.

The read-only audit blocks all non-GET/HEAD requests, including analytics, which can change application behaviour. Robots rules and crawl delay are checked for navigations; per-origin document requests are throttled. Private network targets are refused; `allowLocal:true` enables only loopback demo targets. DNS is checked, but this CLI is a developer tool, not a hardened hosted multi-tenant SSRF boundary.

Login walls, closed shadow roots, cross-origin frames, complex widgets, missing semantic evidence, guard limits and the operation budget can leave residual findings. Fix coverage and human validation remain visible; Lift never certifies full compliance.

## Accessibility statement drafts

`npm run statement -- --result <L1 result.json> [--out dir] [--law eaa|ada|rpwd|all]` writes an owner-editable draft in Markdown and HTML for each legal variant (EU EAA, US ADA, India RPwD Act 2016).

The draft is built only from the recorded scan: the URL, scan date and time in UTC, axe findings before and after, the safety-gate outcome, the number of repairs, keyboard and accessibility-tree simulation results, residual reasons and the configuration ID. Placeholders such as `[ORGANISATION NAME]` and `[ACCESSIBILITY CONTACT EMAIL]` must be completed by the owner.

The status line is data-driven: "Partially meets; N known issues", "Not yet repaired" when the gate blocked repairs, "No known automated issues in this scan" when nothing remains, or "Status not determined" when the scan is unstable or undated. Every output passes a claim neutraliser that replaces "fully compliant", "100%" and "certified" (and similar spellings) with a marker, so no statement claims compliance or conformance.

The legal notes are informational and not legal advice. The owner report has a "Download your accessibility statement" section with the same drafts.

## Repeatable evaluation and repair safety

`npm run eval:fixer -- --config fixer/config.json --targets targets.txt --out artifacts/fixer-eval`

The target file contains one public HTTP(S) URL per line. Evaluation is serial and read-only:
POST/PUT and other write requests are blocked, including requests from page scripts.
This changes some applications; those limits are recorded in each result. No traffic is
sent to candidates by this command. `gate.passed` remains mandatory for edge preparation
and owner approval, and the live recheck repeats the control protocol.

### Controls

Each capture context requests reduced motion, disables CSS animations/transitions,
pauses Web Animations and autoplay media, and blocks service workers. Untreated pages
are captured on at least two loads plus the final load immediately before applying the
combined spec. Axe is repeated within the attempt budget. Any observed change in untreated axe
findings stays unstable, even if later samples agree. Baseline differences may trigger
another diagnostic untreated load. Pages with observed untreated variability
are **unstable, not judged**, score zero gain in the full target denominator, have no
regression penalty, and cannot receive approval. Their delivered spec contains zero
operations. Any candidate preview is saved separately as `candidate-spec.json`, is
confined to the audit context, and is restored to the original document before closing.
If untreated baselines are already unstable, candidate generation is skipped.

The screenshot mask is derived exclusively from untreated captures. Changed pixels are
dilated by two pixels to cover moving edges. Candidate differences are measured only
outside that mask. If too much of the page must be masked, the result is not judged.
This preserves the configured visual threshold rather than increasing it for busy sites.
Swiper, Bootstrap and Slick autoplay are paused through their public instance APIs.
Other script-driven carousels may still require a repeat scan; Lift does not disable
application timers wholesale. The pause APIs are capture-only interventions, never
operations in the delivered repair spec.

New axe findings on elements inserted after the last untreated snapshot are ambiguous
on live pages (for example an advertisement iframe). Those candidates are withheld as
unstable, never treated as a passed regression check. Findings on existing nodes still
block the candidate. Exact node/rule keys are used; improvements elsewhere cannot offset
a newly failing node.

### Repairs

- The operation vocabulary and parser are owned by `runtime/patch-rules.js`. The TS
  wrapper re-exports that list; unknown ops such as `contrast` are rejected. Contrast
  changes use the existing typed `injectCSS` op.
- Non-native keyboard controls require a computed name and an observed activation
  handler. Cursor styling or a role attribute alone is insufficient. The writer emits
  atomic promotion, with a configurable page cap; the runtime rechecks each node and
  enforces a transaction/page cap. Axe runs again after keyboard candidates.
- Paint changes compare actual computed foreground/background ratios before and after,
  including text descendants that inherit colours. Lower ratios, insufficient contrast,
  gradients, background images, transparency and unknown paint are rejected atomically.
- Missing labels use author text, placeholders, icon semantics or destination evidence,
  with sources and review requirements recorded. Missing image descriptions retain the
  existing model/OCR/labelled-rule pipeline. Exact duplicate image alt and visible text
  inside the same link may use `alt=""`; an image-only link cannot lose its name.
- A unique unlandmarked div with the page's only H1, a majority of body text and no
  navigation/banner/sidebar/footer is eligible for `role="main"`. The runtime verifies
  those conditions again. Ambiguous layouts require source repair.
- `aria-hidden="false"` is permitted only for a visible native control that is in the
  tab order, enabled, outside hidden/inert ancestors, with no hidden ancestor to reveal.
- Duplicate IDs are left for source repair. A read-only DOM snapshot cannot prove that
  an ID has no external stylesheet, script, fragment or IDREF consumers.

These are bounded automated checks, not certification or proof of screen-reader usability.
Functional image names and model descriptions still need semantic review. The keyboard
probe uses Tab without activating controls or submitting forms.

### Tunables

All tunables live in `fixer/config.json`; partial JSON overrides are merged by `loadConfig`.

| Setting | Purpose |
| --- | --- |
| `baselineSamples` (2–4) | Untreated loads before candidate probes; one final untreated load is added |
| `stabilityAttempts` (2–5) | Axe attempts per load, requiring consecutive equal results |
| `keyboardRepairLimit` (0–10; default 5) | Maximum atomic keyboard promotions proposed per page |
| `vision.maxImages` (0–32; default 8) | Local vision image budget per page |
| `gemini.enabled`, `gemini.model`, `gemini.maxCalls` | Explicit free-model selection and call budget |
| `vision.local.*` | Shared moondream endpoint, timeout, threads and load ceiling |
| `maxElements`, `maxPatches` | DOM discovery and operation budgets |
| `maxVisualChange`, `visualDiffThreshold` | Visible candidate change and pixel sensitivity |
| `settleMs`, `navigationTimeoutMs`, `requestIntervalMs` | Settle, navigation and origin pacing |

Run heavy jobs with `nice -n 15`, check machine load first, use one Playwright worker and
at most two Vitest workers. Keep local vision requests serial. Use a separate cache:
`LIFT_S2_LLM_CACHE=/path/to/private/cache` (the variable name is retained for compatibility).

### Crawl policy

RFC 9309 §2.3.1.3 allows crawling when robots.txt is unavailable with a 4xx status.
Lift treats 429 as temporary overload and defers, as it does for 5xx and unreachable
robots.txt. Explicit Disallow rules continue to apply. A non-HTML page response gets
one read-only retry using a browser User-Agent that still identifies LiftAccessibilityAudit.

Reference: https://www.rfc-editor.org/rfc/rfc9309.html#section-2.3.1.3

### Early activation observer

`runtime/activation-observer.js` is standalone JavaScript, usable as a blocking external
classic script with the origin's CSP nonce, or at an extension's `document_start` in
the **page world**. It must execute before application scripts. The edge Worker prepends
it as the first element of `head`; config and module loaders remain at the end of head.
The shared demo bootstrap imports it before application handlers are installed.

The read-only interface is `window.__liftActivation`:

```js
window.__liftActivation.version // 1
window.__liftActivation.early   // installed while document was loading
window.__liftActivation.has(element, "click") // observed durable activation listener
```

Listener registration/removal and native `on*` setters are recorded in WeakMaps.
Original methods are always called with their original receiver and arguments. The
observer does not substitute callbacks, dispatch events, walk the DOM, use eval, or
perform network requests. Aborted, removed, once-only and ambiguous registrations do
not authorize a reusable keyboard control. Option getters are not invoked again by
the observer. Late loading records future registrations, but cannot infer past ones;
those nodes fail open unless an actual `onclick` property is directly observable.
The passport packages this file as a separate manifest content script with
`run_at: "document_start"` and `world: "MAIN"`. Its Chromium test verifies that
the observer is installed before the first origin script and records its listener.
The repair engine remains in the isolated extension world: it cannot read the
page-world WeakMaps. Unobserved page handlers remain ineligible there; no untrusted
cross-world messages authorize a repair. Directly observable native `onclick`
properties still require all runtime guards.

### Runtime distribution

`runtime/module-files.json` is the shared distribution manifest for the fixer,
evolution gate and owner exports. `shared/runtime-modules.ts` exposes it to those
consumers. `tests/unit/runtime-distribution.test.ts` walks the actual transitive
imports and verifies the built/served artifacts, so adding a module without
shipping it fails the test. Passport is bundled with esbuild and checked against
its input graph, including its separate early observer entry.

| Distribution path | How dependencies are shipped |
| --- | --- |
| Fixer audit / evolution gate | Manifest-backed request routes; early init observer |
| Plain JS / Shopify / WordPress exports | Manifest-backed copies; early classic observer in integration recipes |
| Passport | Bundled content engine plus MAIN-world document_start observer |
| Worker | `edge/runtime-assets` points at the entire runtime directory |
| Local demo / selfhost / skill | Shared runtime-path resolver or whole-directory static serving |

Exported integration snippets must be placed before application scripts and follow
the owner's CSP policy. WordPress head enqueueing cannot precede scripts a theme
prints before `wp_head`; late observers keep the fail-open behaviour above.

Reference API contracts: [Swiper](https://swiperjs.com/swiper-api#autoplay-methods),
[Bootstrap](https://getbootstrap.com/docs/5.3/components/carousel/#methods).

## Fixture experiment methodology

Historical fleet evidence; all conversions are **SIMULATED**. The live-URL scanner is a separate path documented in the live-URL audit described above.


Eight fixture sites (checkout, signup, pricing, newsletter, donate, booking, login, search). Each has 3–6 real WCAG barriers in control (`data-barrier` markers; axe-core on checkout control). Treatment is the same page with those barriers fixed. Mouse users still convert in control; the lift is accessibility, not a new offer.

**Personas (assumption, not data):** mouse 70%, keyboard 10%, screen-reader 10%, low-vision 10% (`LIFT_PERSONA_MIX`). Blocked personas convert 0% in control; mouse users are never blocked. Expected lift by construction is about `1/(1 − blocked share) − 1` (**+42.9% at 30% blocked**, **+25% at 20%**). Each dashboard row shows observed lift next to that expected value. The size of the lift is set by the assumed mix and which personas each barrier blocks.

**Low-vision / contrast-threshold persona:** 200% zoom is a realism step. The outcome is decided by the WCAG 4.5:1 contrast threshold on computed colours. Unparsed colours throw; translucent colours are composited or rejected.

**Horizon:** one look at a pre-registered n. Fleet uses **~200/arm (400/site)**; single-site default is **300/arm**. Lift’s own floors (not Flagsmith’s) are 50 identities and 5 conversions per arm before `chance_to_win` is treated as a decision. `LIFT_CONTINUE_UNTIL=true` is optional stopping and is off by default because peeking inflates false positives.

**Ingestion:** a Flagsmith snapshot is used only when **each arm’s n exactly matches the local visit log**. `as_of` after traffic is not enough. If the warehouse is still short, the dashboard says **awaiting ingestion** and Lift does not complete.

**Headline:** unweighted median of per-site relative lifts on the **7 real fixes**, source `lift_median_of_flagsmith_lifts`. Pricing is excluded as a designed-to-lose `pull_to_control` pipeline check (60% of treatment conversions dropped by construction; `frictionKeepRate: 0.4` is P(keep); expected −50%). Pooled lift is a sensitivity check, not the headline. Change the `HEADLINE_INCLUDE_DESIGNED_TO_LOSE` constant in [`shared/aggregate.ts`](../shared/aggregate.ts) to true to count all 8. Eight separate tests at 95% with **no multiple-testing correction**.

**Provenance:** every site doc has `producedBy` (`fleet` \| `snapshot` \| `reused` \| `experiment` \| `rebuild`). The fleet aggregate keeps `dataCommitSha` (the HEAD commit when the live run started) separate from `aggregationCommitSha`.

**Bots vs live:** bots get a variant from the Node SDK, then the page is forced with `?lift_variant=` so they exercise the enrolled HTML. Footer says **URL override (no Flagsmith)** in that case. Live humans are assigned by the JS SDK with no query override. `?lift_bot=1&lift_identity=` is loopback-only unless `LIFT_ALLOW_BOT_OVERRIDE=true`. When that env var is the string `true`, the site servers overlay `allowBotOverride: true` onto the served `/config.json` and the in-page identity code reads it from config (so the query override works off loopback in the browser as well). The traffic runner also fails loudly if `LIFT_SITE_URL` is not loopback and that flag is unset.

### Fixture limits

- **Bots, not humans.** Every result surface says SIMULATED. This is a pipeline demonstration, not evidence about real users.
- **Persona mix is assumed**, not measured traffic.
- **Wins are built in** for the real-fix sites: blocked personas convert 0% in control. Pricing is **designed to lose**.
- Each site has one bundled `<site>_a11y` experiment; per-barrier flags are wired but are not separate experiments.
- The legacy fixture scanner reads `data-barrier` markers. The newer live-URL auditor uses rendered pages; see the live-URL audit described above.
- Completing from local math requires `LIFT_ALLOW_LOCAL_DECISION=true` and is labelled everywhere.
- Abandoned experiment IDs are 615, 617, 620, 622, 623, and the unused IDs in 626–651: 626, 627, 628, 629, 630, 631, 633, 634, 636, 638, 639, 641, 643, 645, 646, 648, 649 and 650. The cause of those gaps is unknown. Current dashboard experiments in that range are 632, 635, 637, 640, 642, 644, 647 and 651. Superseded experiment IDs are 586, 593, 605, 613, 614, 616, 618, 619, 621, 624 and 625.
