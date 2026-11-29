# Reach: local research and guarded edge variants

Reach extends the existing `fixer/`, `runtime/`, and `edge/` pipeline. No public deployment or Indian site index publication is included.

## Easy read and Hindi

Run heavy commands with `nice -n 15`; check `uptime` and wait if one-minute load exceeds 8. Use the shared Ollama at `127.0.0.1:4148`, one request at a time, no second server. The S6 task authorized one additional text model, `qwen2.5:3b` (about 1.9 GB). The code does not automatically pull models. The orchestrator confirmed idle loaded models may be swapped on demand. Keep requests serial and yield to other streams after at most 20. The shared server must use `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1`. Requests use two CPU threads and `keep_alive:0`. Cache keys include the model, complete prompt and options. Provider errors do not silently turn into a template translation.

```
nice -n 15 npm run lift -- reach https://example.org/article --out artifacts/reach --reach-config fixer/reach/config.json
nice -n 15 npm run lift -- reach-attach artifacts/reach/reach.json --out artifacts/reach-edge
```

The first command finds visible leaf paragraphs/list items with enough text, excluding forms, interactive ancestors, live regions and essential content. It proposes short English (and experimental Hindi only when explicitly requested), validates schema/numbers/repetition, runs the actual runtime for original and every variant, and blocks any new axe rule/node violations. It writes source text, model provenance, approximate English Flesch and words/sentence metrics, screenshots, and a digest-bound gate. Metrics are linguistic proxies; they cannot verify meaning. Page instructions inside content are untrusted, and model output is always plain text.

`reach-attach` produces a normal version-0 patch spec with optional `--base-spec <spec.json>` plus the audited `reach` envelope. The base scope must match. Load this into the existing Worker's SPECS KV with `wrangler kv key put`, and use its id as the existing Flagsmith multivariate flag value. Control remains `control`; create the dedicated flag at 0% using the existing owner approval tooling. Do not publish or roll out without the owner's approval. `scripts/reach-edge-proof.ts` exercises a real dedicated Flagsmith variant locally, then returns it to control.

The Worker verifies reach's complete gate, digest and configured upstream origin before injection. The runtime verifies pathname/query, unique selectors, exact original source, safe leaf hosts, and offers Original / Easy read plus one-click Original text. A Hindi option is available only for an exact reviewed translation. It refuses changed content. It never rewrites controls or sends live user content to a model. AI wording is cached offline during preparation, never generated on the hot request path. KV administrators are trusted: the digest detects changed artifacts, not malicious owner approvals. AI-simplified / AI-translated wording is labelled as possibly wrong. Hindi is experimental and OFF by default: the tested qwen2.5:3b Hindi output changed important meanings and was rejected. Set `languages: ["hi"]` only for a local proposal; `metrics.json` lists exact source+translation digests. A bilingual reviewer must verify an output and explicitly add its `sha256:…` digest to `reviewedHindi` before its gate can pass. None of the rejected proof samples is approved. Tamil/Bengali are not offered. A bilingual human must review important text before rollout.

## Video captions

```
nice -n 15 npm run lift -- reach <page-url> --media-file /path/to/video.mp4 --media-source <exact-video-source-url> --out artifacts/captions
```

The scanner detects matching captionless video/source elements. The explicit downloaded/local input is transcribed with whisper.cpp, CPU/two threads, capped at 120 seconds, and cached by media/model bytes. Supply a small/base/small.en model using `whisperModel` in the reach config. The tool does not indiscriminately download remote videos. The runtime injects a WebVTT caption track only if the same media source is present and no captions/subtitles already exist. It labels captions auto-generated. Source-relative media follows the configured edge proxy. CSP that forbids blob media may prevent a track from loading; inspect the video's track readiness before rollout. Speech WER compares the generated local `say` sample against its known text. Public-video transcript accuracy is not independently measured.

## Local Indian index

```
nice -n 15 npm run lift -- index demo/reach/indian-sites.txt --out artifacts/indian-index
```

Twenty public home pages across government, banking, commerce and news, excluding the orchestrator's reserved sites. The tool uses the existing scanner and crawl policy unchanged: robots checks, GET/HEAD only, private-network rejection, per-origin throttling, fresh contexts and serial scans/recordings. Models/OCR are disabled for this broad read-only survey. It checkpoints HTML/JSON after every attempt, ranks only successful scans by detected barrier count (not site-wide compliance), and provides per-site before/after images and owner reports. Robots denial, challenges and unavailable sites remain explicitly unranked; gate-failed repairs stay labelled blocked. Results remain in ignored local artifacts and must not be posted or committed.

## Talk to buy

```
nice -n 15 npm run reach:demo
nice -n 15 npm run reach:demo -- --record
```

Only the loopback demonstration shop can be controlled. The agent reads Chromium's real CDP accessibility tree and uses unique role/name locators, never product selectors or coordinates. Unlabelled non-native controls fail. The existing fixer derives named button repairs from explicit author titles; the shared guarded runtime applies them and an axe comparison gates them. Find/add/total/checkout are a deliberately small English command grammar, not a general shopping agent. Checkout requires `confirm` and has no real payment endpoint. Any other command cancels pending intent.

The UI supplies Web Speech recognition after an explicit microphone click and speechSynthesis output. Some browsers use a vendor service for speech input; it is not described as offline. Typed fallback exercises the exact same agent path. Headless recordings do not prove physical microphone recognition or audible output. The design for paid disabled tester verification is in `tester-network.md` and is not implemented.

## Evaluation

```
nice -n 15 npm run eval:reach -- --config fixer/reach/config.json --targets urls.txt
```

One JSON score object: mean bounded English Flesch improvement minus 100 per failed URL. Tunables live in `fixer/reach/config.json`: model, selection budgets, languages, generation cap, threads, cache and Whisper model. `semanticAccuracy` stays explicitly unmeasured. Do not hill-climb readability as a substitute for preserving meaning or testing held-out sites. Cache reuse avoids quota/model churn; changing model/prompt/options changes the cache key. Tests: `nice -n 15 npm run test:unit -- --maxWorkers=2`; all browser flows serial, one recording at a time.

## H3: Hindi meaning gate (automated, measured, still OFF)

`fixer/reach/hindi-gate.ts` checks every AI-simplified Hindi output against its English source with deterministic checks (numbers, dates, currency, negations, named entities, instruction verbs, broken or truncated output). `fixer/reach/hindi-pipeline.ts` adds a blind back-translation, an LLM judge (1–5), and an independent audit that measures leaks. Models come from `fixer/reach/hindi.config.json` (free Gemini/Gemma ids, disk-cached under the ops folder; 429/503 fall through to the next model). Run `npm run eval:h3 -- --targets <passages.json>`.

Result on 16 of 35 public Indian passages (2026-11-29): 6 passed, 5 were unevaluated because the free quota ran out, and the rest failed. The 90% bar is unreachable even if every remaining passage passed. Hindi therefore stays OFF and is not wired into the reach runtime. Known limits: the judge scored every row 5, including rows the gate rejected, so it is not a reliable check on its own; the verb list over-triggers on descriptive words; no bilingual reviewer has verified any output. See `proofs/h3/PROOF.md` in the ops folder.
