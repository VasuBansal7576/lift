# Persona Panel API

`import { runPanel } from './panel/index.ts'` returns `Promise<PanelReport>`; all public types live in `panel/types.ts`.

```ts
const report = await runPanel({
  url: "https://example.org", // OR pageFactory: async (context, persona) => context.newPage()
  task: {
    description: "Find the documentation",
    success: { kind: "url", includes: "/docs" },
  },
  seed: 12,
  outputDir: "/tmp/lift-panel",
  variant: {
    id: "candidate-123",
    apply: async (page) => {
      /* inject gated patch */
    },
  },
});
```

The factory receives a fresh video-recording BrowserContext for each persona/variant and must return a page in it, already navigated. The runner closes every context and its own browser. An injection runs after each document navigation and before observations. It must be idempotent. The panel applies no patch itself; L2 must axe-gate candidates before calling it.

Baseline always runs. A supplied variant runs in independent contexts with matching seeds. `before` and `after` contain persona results, each with completion, step count, elapsed wall time, failure reason, trace JSON path, screenshot path, and video path (null when recording is disabled or recording creation failed). Planner provenance is `llm`, `heuristic`, or `mixed`. Failures are results, not fabricated passes.

Infrastructure errors are identified separately. Output is JSON-serializable and saved at `jsonPath`.

Five persona IDs: `blind`, `keyboard`, `tremor`, `low-vision`, `cognitive`. Every report carries `label: 'SIMULATED'`; these agents approximate access barriers and are not disabled user research or compliance testing. Headline: `5 of your customers tried to buy; N could not` (task description remains visible).

Success is an independently evaluated URL substring, visible-text substring, or accessibility role/name condition. No CSS selector success predicates. Read-only by default: submissions and non-GET requests are blocked; explicitly opt into local task mutations with `allowMutations: true`.

CLI: `npm run panel -- --url https://example.org --task 'Find documentation' --success-url /docs --seed 12 --out /tmp/lift-panel`.
Use `--success-text TEXT` or `--success-ax NAME [--success-role ROLE]` instead. `--config FILE` loads JSON tunables. `--patch FILE` loads an ES module exporting an idempotent `apply(page, persona)` function and optional `id` for before/after runs.

Tunables live in `panel/config.json`: provider/model, jitter radius, zoom/blur, and step/time/token budgets. `npm run eval:panel -- --config panel/config.json --targets targets.json` prints one JSON score object; targets are an array of `{url, task, seed?}`. Scores are SIMULATED completion rates, never real conversion rates. The limits below explain what these measurements can establish.

## Constraints and evidence

- Blind observations come from Chromium's CDP accessibility API only: roles, names, states and tree order. The planner receives no screenshot, DOM, selector or current URL. It activates only a role/name pair present in that observation. The independent success assessor can inspect the requested condition; its data never enter planning.
- Keyboard observations contain only the currently focused accessibility node. Actions are Tab, Shift+Tab, Enter, Space, four arrows, Escape, or stop. Text entry is intentionally unavailable for this strictly key-limited persona.
- Sighted personas get the actual viewport screenshot. Gemma receives pixels plus OCR; text-only Qwen receives Tesseract OCR with viewport coordinates. This is a limited vision approximation that misses icons/unread text; it never substitutes DOM targets. Install the free `tesseract` CLI for OCR (`OMP_THREAD_LIMIT=1`).
- Tremor offsets every pointer click with a seeded uniform-disk displacement. Failed clicks consume a step; there is no guaranteed target click after a miss. Low vision sets the root to 400% CSS zoom/reflow, then applies the configured Gaussian blur in captured screen pixels; observations and clicks stay in that viewport. Horizontal panning is available for content that does not reflow.
- Cognitive load has a smaller step, prompt-token estimate and wall-time budget. Visible running animations/media, modal dialogs and timer elements consume extra step budget. These are approximations; arbitrary JavaScript countdowns, distracting static content and semantic difficulty are not fully detected.
- Model actions are validated against a closed action set. Invalid JSON/errors get a labelled deterministic ranking fallback. Google HTTP 429 switches to cached/local Qwen, then to the labelled heuristic if local planning also fails; there is no blind retry. Every model attempt caches either its validated action or a safe error under the configured cache. The cache key includes model, provider, prompt, screenshot digest and seed. A cached response repeats the plan; live websites and timings are not deterministic.
- A stop action cannot claim success. Only the independent success predicate marks completion. The task text must describe its destination accurately; a URL condition that is true at entry is a trivial task and should not be used as journey evidence.
- Runs are sequential (one recording at a time). Invoke with `nice -n 15`. The runner defers at load >8 and closes its own contexts/browser. It uses an existing shared Ollama server and never stops a server owned by another process.
- Default read-only guards block form submissions, non-GET/HEAD/OPTIONS requests, service workers and `window.open`. They can break some sites. GET links can still have server-side effects; use public informational/navigation tasks. Page factories and injections are trusted integration code, outside the planner action boundary.

## Owner report

After `lift scan URL --out DIR`, run:

```sh
nice -n 15 npx tsx fixer/cli.ts panel DIR/result.json --task-file task.json --panel-config panel/config.json
```

`task.json` is a `PanelTask`. This requires a passed gate, runs the exact spec before/after, copies flat video assets into the owner report directory, and attaches results bound to the spec digest. The report's headline becomes the customer panel headline. A changed spec hides stale panel evidence. The panel does not send traffic or approve a rollout.

## L2 optional fitness

Evolution JSON accepts `panelFitness: { "enabled": true, "task": { "description": "…", "success": { "kind": "text", "includes": "…" } }, "config": { "provider": "ollama", "model": "qwen2.5:3b" } }`.
Default is disabled. If a candidate's panel is unknown, no barrier score is inferred. The evolution continues with statistical selection; panel fitness affects parents only when every eligible candidate has a complete measurement. Only axe-gated candidates are measured, serially. Each fitness measurement includes baseline and injected runs; only the injected run supplies fitness.

The injection is reapplied after checkpoint restoration and navigation. Persisted per-persona completion is labelled SIMULATED and used as mutation-parent fitness. It does not emit conversions, replace Flagsmith confidence intervals, change the statistical champion, or permit rollout. The Guardrail consumes the public `runPanel` contract for per-need experiment guardrails.

## Generic calibration controls

`nice -n 15 npx tsx tests/panel/controls.ts /tmp/lift-panel-controls [--llm]` records negative, repaired and plain baseline pages for every persona. They use an independent local route fixture; production perception, action, success and fitness code contains no fixture/hostname branch.

The motor control uses reproducible seeds12–31 and real neighbouring destinations: seeded pointer error can miss a 16px control and enter a neighbour, while a larger control catches the same offset. This is not a universal assertion that motor users can never hit 16px controls. Model/seed changes require re-calibration, not invented failures.

Sighted perception runs two serial OCR passes: the actual viewport, and a pixel-derived atlas of inverted dark regions, mapped back to viewport coordinates. It detects white-on-dark button text without querying DOM targets. Low vision retains individual OCR words meeting the configured rendered-pixel contrast floor (`lowVisionMinContrast`), and clicks must fall on a retained word.

This approximates contrast sensitivity; it is not a medical model of visual acuity. OCR can still miss icons, stylized text, or unfamiliar scripts.

Trace `auditAfter` is independent assessor data (`document.activeElement`, URL) for debugging action leakage. It is never passed to the planner. Blind activation uses a Playwright accessible-role/name click adapter. This can approximate a virtual-cursor default click on a named native control, but is not a recorded NVDA/VoiceOver session and cannot establish their exact name computation or behaviour.

## Stochastic rates and seed overlap (additive v1 contract)

Tremor now runs `stochasticRollouts` seeds (default 20), without video, bounded by `stochasticTimeBudgetMs` (default 180000). Seeds are `input.seed + i`, paired before/after. The planner seed stays fixed to the base seed so repeated observations reuse cached plans. Only pointer displacement varies.

Individual rollouts and their recorded representative replays share the same time limit: the lower of `maxTimeMs` and the 30s rollout safety cap. Other personas have no explicit random action process; LLM/live-site nondeterminism remains a limitation, not a claim of human variation.

Each tremor result has optional `rates: PanelRates`: measured `completed/total`, `completionRate`, `ci95` (Wilson 95% sampling interval), `scheduled`, `excluded`, `complete`, `seeds`, `samples`, and representative success/failure attempts. Samples include seed, sampleId, outcome, elapsed time and trace path.

Infrastructure errors are excluded, and a budget-shortened panel has `complete:false`; consumers must not treat unmeasured seeds as failures or use incomplete rates for fitness. Every rollout retains a trace. The first observed success and failure are replayed with video; replay drift is labelled. Scalar `completion` describes the representative attempt, and is retained for earlier integrations. Fitness uses measured rates.

Guardrail callers should pass `sampleScope: 'target:flag:variant:revision'` and deduplicate `rates.samples` by `sampleId`, ignoring samples with `error`. The ID hashes that scope, task, policy config and rollout seed. Cache directory, rollout count, aggregate time budget and base planner seed are excluded so overlapping seed ranges are not counted again when a batch size/base changes.

Policy or revision changes deliberately create a new cohort; do not pool their counts without an explicit analysis. If scope is omitted, URL plus variant is the fallback and cannot distinguish invisible forced variants or target revisions. Repeated calls with the same seed range are replay evidence, not new independent samples.

The owner report shows completed/total, point rate, Wilson interval and both representative clips. The headline refers to representative attempts; the rates carry the repeated-trial evidence. These intervals quantify only the seeded simulation, never disabled-user performance, real conversion probability or population prevalence.

## Bounded exploration

The LLM ranks a closed candidate set; it cannot stop the search or invent navigation. Keyboard candidates are generated from the currently focused node, Tab/Shift+Tab, and the keys appropriate for that widget. Blind candidates are named controls from the current AX tree. Sighted candidates are screenshot text/region points plus scrolling.

The runner traverses perceived states, tries alternatives, and restores a checkpoint by navigating back to the original entry URL and replaying already-observed actions. No direct navigation to a task destination is generated. Every replay action is revalidated against the persona's current perception, and pointer replays retain jitter.

`maxStates`, `maxCandidatesPerState`, step/time and cognitive budgets bound this search. `PersonaResult.exploration` reports `status`, `states`, `unexplored` and `backtracks`. `unreachable` means no route in the fully explored constrained/perceived state graph, not proof that no human or other assistive technology can use the site. `budget` means the search was censored; untried states/candidates or a drifting checkpoint remain.

Guardrails must not treat a deterministic persona's search-budget outcome as evidence of an inaccessible variant. Stochastic rates remain rates of reaching the stated goal within the configured simulation budget; per-sample exploration status is retained for policy decisions. Infrastructure failure remains separate.

Checkpoint restoration requires an HTTP(S) entry URL and a replayable read-only journey. Dynamic state, authentication, irreversible steps and nondeterministic pages can invalidate a checkpoint; this is reported as budget/unknown rather than inventing an unreachable result. Quoted task text can be typed into a perceived control; a keyboard-only persona remains restricted to its specified key set.

## Remote vision privacy and quota

Local `ollama` / `qwen2.5:3b` is the default. Remote Google planning requires both `provider: "gemini"` and `allowRemoteVision: true`. Only HTTP(S) public pages pass the remote policy; private/reserved network destinations stay local. Local demo pages require an explicit loopback origin/path in `remoteDemoUrls` (default empty). Redirect destinations are checked before each remote call.

This is a provider policy, never a site-specific scoring branch. Use fresh unauthenticated public-page contexts; do not opt private/customer sessions into a public-page proof.

For approved free-tier runs set `model` to an available free model, e.g. `gemma-4-26b-a4b-it`, and load `GEMINI_API_KEY` solely from `~/.config/lift/lift.env`. Sighted screenshots can be sent to Google; blind and keyboard never supply pixels. Reports say **"page screenshots sent to Google Gemini API"** whenever that occurred, including an attempted request that returned429 or a cached result derived from a previous upload.

Every attempt is cached by provider/model/prompt/image/seed. A cached429 goes directly to labelled local Qwen. A model-wide on-disk cooldown (Retry-After seconds, at least60s) also routes new prompts locally after429. Gemma4 requests minimal thinking and excludes thought-channel parts from action parsing, following the [official API guide](https://gemma.ai/deployment/gemini-api/).

Report and trace provenance retain configured and actual providers/models, fallbacks and cache hits. `recordVideo:false` enables headless consistency checks without recording.

## Unknown measurements

Budget exhaustion, infrastructure errors, incomplete motor cohorts, and failed motor rollouts censored by search budgets are **not yet measurable** for barrier inference. `PanelRun.unmeasured` reports this count; `completed` / `failed` and the headline count only sufficiently measured representative outcomes. Raw completion facts and within-budget motor rates remain in `results`.

Owner reports group these personas under “Not yet measurable on this page”; the main title uses the measurable count whenever any persona is unknown. They must never be presented as measured accessibility failures.

## Current measured limits

On the recorded shop, the final Gemma4 run completed motor20/20 and cognitive tasks before and after the same gated accessible-name patch; a matched heuristic run reached motor0/20 and remained budget-unknown for cognitive. Low vision stayed unknown in those historical runs. Their blur ran in CSS pixels before magnification; current perception blurs the captured viewport so zoom does not amplify the kernel. At400% the cart was visible, but those OCR/contrast-filtered candidates and bounded ranking did not reliably ground that icon/menu route.

Do not classify that as a measured low-vision barrier. CSS-root zoom is a magnification/reflow approximation, not a complete browser-zoom or screen-magnifier model. The owner title uses measurable counts while any persona is unknown.

The cart's34×31px target and the revealed checkout link's roughly145×33px target are unchanged by the accessible-name patch. The heuristic did not aim at either control, so its zero completion rate cannot establish a pointing-size failure. These are assessor-only rectangle measurements, never planner input or conformance findings.

Local Qwen remains the default; the full final provider comparison used opt-in Gemma4 versus heuristic, and the separate10-seed keyboard audit used Qwen with labelled fallbacks.

The low-vision screenshot artifact is the blurred perception image. Its browser video records the underlying magnified page; the blur is applied to screenshot pixels before OCR and planning rather than as page CSS. This avoids multiplying its radius by the zoom factor. Neither artifact is a recording of a person with low vision. The matched four-page recheck and remaining unknown are documented in [magnification evidence](../docs/evidence/low-vision-cloud-real.md).

