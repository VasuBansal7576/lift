# How Lift works

A missing name, low contrast or a hover-only control can block an ordinary task. Lift scans the rendered page, proposes bounded repairs and runs them through safety gates. Flagsmith delivers the approved variant; source export lets the owner move the fix into their code.

## Scan, review and export

```sh
npm run scan -- https://example.org/path --out artifacts/site
npm run lift -- report artifacts/site/result.json --port 4140 --rollout 10
npm run lift -- edge artifacts/site/result.json --out artifacts/worker --port 4141
npm run lift -- export artifacts/site/result.json --repo /path/to/site-repo --file index.html --out artifacts/export
```

A scan saves the result, validated spec/config, before/after screenshots, difference image, accessibility-tree text, report and optional recording. Approve repeats the live gate. The owned rollout flag starts at 0%; Undo returns it to control. Allocation read-back can precede public SDK propagation. Undo changes the next navigation, not an already-open document. The watchdog must remain running and needs reachable Flagsmith to roll back.

A source export needs the exact active URL/spec approval receipt. It produces static HTML diffs and plain module, Shopify or WordPress assets for review. It does not publish a source PR. Native source changes lose dynamic runtime backstops: run the same staging gate before shipping.

The runtime permits only typed, allowlisted operations, with a 50-operation limit. It checks actual names, geometry, paint and activation evidence. Keyboard promotion needs an observed handler and a computed name; a role or pointer cursor alone is insufficient. An early page-world activation observer records handlers before application scripts. Late or isolated-world observation cannot prove earlier registrations. All distributed runtime modules come from `runtime/module-files.json`.

Untreated loads, stable full-page axe, task probes and a visual comparison precede approval. New node/rule failures cannot be offset by improvements elsewhere. Capture-only animation/carousel pauses and masks stabilize the comparison; they never become delivered repair operations. Unstable pages get empty specs, zero gain and no approval. Duplicate IDs, unknown paint and ambiguous layouts need source repair.

Audit requests are read-only GET/HEAD, with robots checks, per-origin pacing and private-network rejection. This can break applications. The audit bypasses CSP to measure repair potential; the [Worker](edge.md) independently respects CSP and can fail open. It is a developer tool, not a hardened multi-tenant scan service.

## Image descriptions

Names use author metadata, visible context, semantic icons or destinations. Descriptive image crops can go through Gemini, a loopback Ollama provider or labelled rules. Sources and semantic uncertainty stay separate in `patchEvidence` and `altQuality`. Unverified filename/context guesses earn no reduction reward. Photos with no accepted description remain unfixed.

The configurable default Gemini model is `gemma-4-26b-a4b-it`; recorded generation returned HTTP 503, so that proof uses the labelled local/rule fallback. Earlier Flash-Lite image requests succeeded. Quota and model availability are external limits. Responses pass schemas and a content-keyed private cache; 429/503 stop further cloud work for that page, with no paid fallback or blind retries. `LIFT_S2_LLM_CACHE` overrides the cache.

Local Moondream uses the existing loopback server at `127.0.0.1:4148` and serial requests. The CLI starts no server or weight download. Model digest, image SHA-256, prompt and options identify cached output. Generic, unloaded, tiny, uncertain or contradictory descriptions are withheld. The 125-character cap and automatic gates do not establish factual accuracy; the ten-image gallery retains mistakes for review. Optional Tesseract reads high-confidence text only from small functional image links, at most 2 images/second.

## Hear your page

Run `npm run instant`, or `npm run lift -- scan URL --hear --out artifacts/review`. The report streams initial findings, then shows the full gate. On macOS it plays before/after speech synthesized from real Chromium accessibility-tree roles and names, with transcripts, WAV downloads and a waveform. It is not a screen-reader recording. `--controls` adds the guarded owner controls; a plain preview configures no traffic.

Final timing on eight public training URLs: six passed, two failed; median/p90 19.00s/26.06s versus 21.47s/23.60s baseline. P90 regressed. Zero-model samples do not establish model acceleration. Structural reuse matched 1/7 eligible barriers in the revised holdout and showed no defensible latency gain; `fingerprints.enabled` and `.learn` default off. Each page still gets its own full gate.

## Native delivery

`npm run lift -- native RESULT.json --out artifacts/native` separately verifies a supported HTMLRewriter bundle, binding exact HTML/CSP/path/query/spec/targets by SHA-256. Two untreated controls, stable axe, tasks, visuals and JavaScript-disabled checks run again. `LIFT_NATIVE_REWRITE=true` is opt-in. Two buffered parsing passes prevent partial output reaching the visitor; source drift, missing bindings, CSP or Flagsmith failure returns original bytes.

Native names cover nonempty `aria-label`, `lang` and image `alt`; decorative removal and guard-dependent behavior stay in the client path. Colour rewriting requires a static, self-contained script-free page with proven opaque inline paint and compatible CSP. Warm delivery on one owned synthetic page measured 20.32ms median/37.11ms p90 across 20 samples. The 367× ratio compares cold authoring with warm delivery, not a new-site gate or production latency guarantee.

## Gated evolution

```sh
npm run --silent eval:evolution -- --config orchestrator/config/evolution.json --targets orchestrator/config/checkout-targets.json
```

Dry run generates and gates one population, with `score:null`. Explicit `apply:true` creates a new multivariate flag and native Experiment per generation. Remote use requires `allowRemote:true`; `--selfhost` selects namespaced credentials. Keys stay in the private env file. Provider/schema failures remain labelled, and unsupported drafts become a disclosed template fallback or stop when fallback is disabled.

Fresh browser gates compare each candidate against the current champion, not just the original. Actual task actions drive SIMULATED completion across mouse, keyboard, accessibility-tree, low-vision, motor and cognitive proxies. All arms share the same seeded keep probability. Tasks need an integrated site and explicit task adapter; arbitrary external pages cannot honestly emit these experiment events.

Flagsmith reports counts, conversions, `chance_to_win`, lift and interval bounds. Sample/conversion floors, a positive lower bound and the configured lift/chance thresholds precede promotion. Inconclusive results preserve the champion. Actual measured parents supply crossover/mutation; interrupted checkpoints preserve observed outcomes and retry only unfinished identities. The original `npm run orch` runner remains compatible.

`npm run orch -- --approve ID` requires `APPROVE ID` at a TTY and fresh results; it completes and verifies 100/0 allocation. Remote use needs `--allow-remote`. No authenticated phone rollout exists. Recorded approval uses a disclosed harness. The measured lifecycle was 40.5 minutes; 425 minutes manual work and the 384.5-minute difference are estimates.

## Session support

L3 computes six independent need states inside the browser: overload, reading difficulty, motor difficulty, time pressure, lost/memory and form struggle. They are tentative support needs, not diagnoses. Raw interaction signals, key contents and field values are not sent. A separate random session identity and six transient booleans go to Flagsmith; returned flags and the experiment's `adapt` capability control support.

Responses include pausing supported autoplay/animations, reading spacing and line focus, requested read-aloud/summary, larger targets, a recap and guided form help. A flow banner says “We simplified this page”, with Undo and Keep always. Undo restores the mutation journal and opts out for that tab session; persistent local preferences store support choices, not need labels. The timer display may freeze, but remote deadlines need the host to honor `lift:extend-timeout`.

The Worker can re-evaluate session bits on the next HTML response when `LIFT_L3_ENABLED=true`. Its cookie expires with the session; malformed/future/>120s stale state is rejected. Either evaluation failing serves original HTML. A blocked runtime cannot provide interactive Undo for pre-applied presentation.

Run `npm run l3:v2:bootstrap`, `npm run l3:demo -- --port 4180`, and open `/v2.html`; `--selfhost` selects OSS. Do not load v1 and v2 together. Run `npm run l3:v2:experiment -- --gate-only` before SIMULATED event traffic. The first 90 malformed JSON-keyed exposures remain excluded; valid control/calm groups use the authoritative SDK variant key plus experiment metadata. [Results and correction](evidence/README.md#session-support).

## Passport preferences

Run `npm run passport:build`, then load `dist/passport/` unpacked in Chrome. Saved `chrome.storage.local` preferences apply without a reload, subject to the same runtime/axe gate and explicit Undo. Text scales 1.25×; spacing floors are 1.5× line, 2em paragraph, 0.12em letter and 0.16em word. Targets reach 44×44px, with a 3px two-colour focus ring. Closed roots, cross-origin frames, strict CSP and later SPA replacements can prevent support; refresh recomputes baselines.

Optional session sharing sends seven transient needs through an owner-declared same-origin proxy or existing L3 public client config. It is off by default; the site can observe applied support. The local reading aid is excerpt/vocabulary substitution, not an AI rewrite.

## Ask image and quick support

With the passport loaded, focus/hover an image and press Alt+I. Describe/text questions use local `qwen2.5vl:3b`; answers say “AI description, may be wrong”. Colour questions also show an independent whole-image pixel check. On 18 new images, 3 of 54 answers were wrong (about 1 in 18); the earlier 6 of 90 came from the 30 images used to choose the design. Only img elements and wrapping links/buttons are supported, not SVG, CSS backgrounds or video frames.

The local Ollama endpoint is `http://127.0.0.1:4148`; allow `chrome-extension://*` in `OLLAMA_ORIGINS`. Cross-origin image fetches omit cookies/referrer, time out after 8 seconds and cap content at 6 MB; images downscale to 768px. Output is capped at 80 tokens and two sentences; invented questions, structured junk and empty output become plain errors. The first answer after loading takes several seconds.

Alt+L opens five support actions: Read it to me, Calmer, Bigger, Simpler and Help me fill this. Both dialogs have labelled modal semantics, trapped/restored focus and Escape; shortcuts can be changed in Chrome's extension shortcuts. Tested states have zero axe violations under WCAG 2.2 A/AA plus best practice.

## Agent readiness and deploy guard

`npm run lift -- agent-ready --tasks TASKS.json --result RESULT.json --config CONFIG.json` measures the exact spec through accessible role/name actions and independent success assertions. A five-task benchmark completed 1/5 before and 3/5 after, retaining two public failures. The audit bypasses CSP; it does not prove production injector availability.

`npm run lift -- guard URL --baseline RESULT.json --approval APPROVAL.json --interval 60000 --out artifacts/guard` watches an approved baseline. The idle interval is milliseconds, minimum 10000, after each sequential scan. Regression or scan failure attempts verified rollback to 0%, revokes approval, gates a replacement and stages it for review. It does not approve a new baseline automatically. Local KV updates require explicit edge config/state arguments; unreachable Flagsmith is “rollback unavailable”, not success. Keep the process running.

## Text, captions and shopping commands

`npm run lift -- reach URL --out artifacts/reach --reach-config fixer/reach/config.json` proposes easy-read text using local `qwen2.5:3b`. Exact source/translation digests and runtime/axe gates bind delivery. Readability metrics cannot verify meaning. Hindi remains OFF: a later 16-of-35 passage evaluation had six passes, five quota-unevaluated rows and the rest failed; no bilingual review is claimed. Tamil/Bengali are unavailable.

An explicit `--media-file FILE --media-source URL` uses bounded local Whisper transcription and adds labelled generated WebVTT only to the matching captionless video. Public-video accuracy is unmeasured. The local 32-word sample had two edits, WER 6.25%.

`npm run reach:demo` runs a loopback-only shopping agent on accessibility-tree roles/names. Typed and speech commands share the path; checkout needs explicit confirmation and has no payment endpoint. The recording proves typed commands, not a physical microphone. The 20-site Indian index stays unpublished: 13 scans, seven unranked. Paid disabled-tester verification remains a design: paid consented sessions, optional recordings, counterbalanced original/repaired tasks and paid retests; no sessions or payments are claimed.

## Accessibility statements

`npm run statement -- --result RESULT.json --out artifacts/statement --law eaa|ada|rpwd|all` writes owner-editable Markdown/HTML drafts from the exact scan. Complete the organisation/contact placeholders and review residual findings. Status comes from the gate and findings; a claim neutraliser removes compliance/certification wording. Legal notes are informational, not legal advice.

## Evaluate

Tunables: [repair](../fixer/config.json), [evolution](../orchestrator/config/evolution.json), [session support](../runtime/l3-config.json), [reading/media](../fixer/reach/config.json). Keep requests serial on a shared machine; one browser worker, at most two unit workers. Use a private cache and no paid fallback.

```sh
npm run --silent eval:fixer -- --config fixer/config.json --targets targets.txt
npm run --silent eval:evolution -- --config orchestrator/config/evolution.json --targets targets.json
npm run eval:l3 -- --config runtime/l3-config.json --traces data/l3-traces
npm run --silent eval:reach -- --config fixer/reach/config.json --targets urls.txt
```

Scores are bounded tuning objectives, not compliance percentages or evidence about people. [Recorded results and limits](evidence/README.md).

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
