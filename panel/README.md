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
