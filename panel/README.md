# Persona Panel API v1 (S12 → S13)

`import { runPanel } from './panel/index.ts'` returns `Promise<PanelReport>`; all public types live in `panel/types.ts`.

```ts
const report = await runPanel({
  url: 'https://example.org', // OR pageFactory: async (context, persona) => context.newPage()
  task: { description: 'Find the documentation', success: { kind: 'url', includes: '/docs' } },
  seed: 12,
  outputDir: '/tmp/lift-panel',
  variant: { id: 'candidate-123', apply: async (page) => { /* inject gated patch */ } },
});
```

The factory receives a fresh video-recording BrowserContext for each persona/variant and must return a page in it, already navigated. The runner closes every context and its own browser. An injection runs after each document navigation and before observations. It must be idempotent. The panel applies no patch itself; L2 must axe-gate candidates before calling it.

Baseline always runs. A supplied variant runs in independent contexts with matching seeds. `before` and `after` contain persona results, each with completion, step count, elapsed wall time, failure reason, trace JSON path, screenshot path, and video path (null only if browser/recording creation failed). Planner provenance is `llm`, `heuristic`, or `mixed`. Failures are results, not fabricated passes. Infrastructure errors are identified separately. Output is JSON-serializable and saved at `jsonPath`.

Five persona IDs: `blind`, `keyboard`, `tremor`, `low-vision`, `cognitive`. Every report carries `label: 'SIMULATED'`; these agents approximate access barriers and are not disabled user research or compliance testing. Headline: `5 of your customers tried to buy; N could not` (task description remains visible).

Success is an independently evaluated URL substring, visible-text substring, or accessibility role/name condition. No CSS selector success predicates. Read-only by default: submissions and non-GET requests are blocked; explicitly opt into local task mutations with `allowMutations: true`.

CLI: `npm run panel -- --url https://example.org --task 'Find documentation' --success-url /docs --seed 12 --out /tmp/lift-panel`.
Use `--success-text TEXT` or `--success-ax NAME [--success-role ROLE]` instead. `--config FILE` loads JSON tunables. `--patch FILE` loads an ES module exporting an idempotent `apply(page, persona)` function and optional `id` for before/after runs.

Tunables live in `panel/config.json`: provider/model, jitter radius, zoom/blur, and step/time/token budgets. `npm run eval:panel -- --config panel/config.json --targets targets.json` prints one JSON score object; targets are an array of `{url, task, seed?}`. Scores are SIMULATED completion rates, never real conversion rates. See implementation notes and limitations below as implementation lands.

## Constraints and evidence

- Blind observations come from Chromium's CDP accessibility API only: roles, names, states and tree order. The planner receives no screenshot, DOM, selector or current URL. It activates only a role/name pair present in that observation. The independent success assessor can inspect the requested condition; its data never enter planning.
- Keyboard observations contain only the currently focused accessibility node. Actions are Tab, Shift+Tab, Enter, Space, four arrows, Escape, or stop. Text entry is intentionally unavailable for this strictly key-limited persona.
- Sighted personas get the actual viewport screenshot. Gemma receives pixels plus OCR; text-only Qwen receives Tesseract OCR with viewport coordinates. This is a limited vision approximation that misses icons/unread text; it never substitutes DOM targets. Install the free `tesseract` CLI for OCR (`OMP_THREAD_LIMIT=1`).
- Tremor offsets every pointer click with a seeded uniform-disk displacement. Failed clicks consume a step; there is no guaranteed target click after a miss. Low vision sets the root to 400% CSS zoom/reflow plus configured blur; observations and clicks stay in that viewport.
- Cognitive load has a smaller step, prompt-token estimate and wall-time budget. Visible running animations/media, modal dialogs and timer elements consume extra step budget. These are approximations; arbitrary JavaScript countdowns, distracting static content and semantic difficulty are not fully detected.
- Model actions are validated against a closed action set. Invalid JSON, errors and HTTP 429 get a labelled deterministic fallback with no blind retry. Every model attempt caches either its validated action or a safe error under the configured S12 cache. The cache key includes model, provider, prompt, screenshot digest and seed. A cached response repeats the plan; live websites and timings are not deterministic.
- A stop action cannot claim success. Only the independent success predicate marks completion. The task text must describe its destination accurately; a URL condition that is true at entry is a trivial task and should not be used as journey evidence.
- Runs are sequential (one recording at a time). Invoke with `nice -n 15`. The runner defers at load >8 and closes its own contexts/browser. It uses an existing shared Ollama server and never stops a server owned by another stream.
- Default read-only guards block form submissions, non-GET/HEAD/OPTIONS requests, service workers and `window.open`. They can break some sites. GET links can still have server-side effects; use public informational/navigation tasks. Page factories and injections are trusted integration code, outside the planner action boundary.

## Owner report

After `lift scan URL --out DIR`, run:

```sh
nice -n 15 npx tsx fixer/cli.ts panel DIR/result.json --task-file task.json --panel-config panel/config.json
```

`task.json` is a `PanelTask`. This requires a passed gate, runs the exact spec before/after, copies flat video assets into the owner report directory, and attaches results bound to the spec digest. The report's headline becomes the customer panel headline. A changed spec hides stale panel evidence. The panel does not send traffic or approve a rollout.

## L2 optional fitness

Evolution JSON accepts `panelFitness: { "enabled": true, "task": { "description": "…", "success": { "kind": "text", "includes": "…" } }, "config": { "provider": "ollama", "model": "qwen2.5:3b" } }`.
Default is disabled. Only axe-gated candidates are measured, serially. Persisted per-persona completion is labelled SIMULATED and used as mutation-parent fitness. It does not emit conversions, replace Flagsmith confidence intervals, change the statistical champion, or permit rollout. S13 consumes the public `runPanel` contract for per-need experiment guardrails.
