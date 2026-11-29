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

## Stochastic rates and seed overlap (additive v1 contract)

Tremor now runs `stochasticRollouts` seeds (default 20), without video, bounded by `stochasticTimeBudgetMs` (default 180000). Seeds are `input.seed + i`, paired before/after. The planner seed stays fixed to the base seed so repeated observations reuse cached plans. Only pointer displacement varies. Other personas have no explicit random action process; LLM/live-site nondeterminism remains a limitation, not a claim of human variation.

Each tremor result has optional `rates: PanelRates`: measured `completed/total`, `completionRate`, `ci95` (Wilson 95% sampling interval), `scheduled`, `excluded`, `complete`, `seeds`, `samples`, and representative success/failure attempts. Samples include seed, sampleId, outcome, elapsed time and trace path. Infrastructure errors are excluded, and a budget-shortened panel has `complete:false`; consumers must not treat unmeasured seeds as failures or use incomplete rates for fitness. Every rollout retains a trace. The first observed success and failure are replayed with video; replay drift is labelled. Scalar `completion` describes the representative attempt, and is retained for earlier integrations. Fitness uses measured rates.

Guardrail callers should pass `sampleScope: 'target:flag:variant:revision'` and deduplicate `rates.samples` by `sampleId`, ignoring samples with `error`. The ID hashes that scope, task, policy config and rollout seed. Cache directory, rollout count, aggregate time budget and base planner seed are excluded so overlapping seed ranges are not counted again when a batch size/base changes. Policy or revision changes deliberately create a new cohort; do not pool their counts without an explicit analysis. If scope is omitted, URL plus variant is the fallback and cannot distinguish invisible forced variants or target revisions. Repeated calls with the same seed range are replay evidence, not new independent samples.

The owner report shows completed/total, point rate, Wilson interval and both representative clips. The headline refers to representative attempts; the rates carry the repeated-trial evidence. These intervals quantify only the seeded simulation, never disabled-user performance, real conversion probability or population prevalence.

## Bounded exploration

The LLM ranks a closed candidate set; it cannot stop the search or invent navigation. Keyboard candidates are generated from the currently focused node, Tab/Shift+Tab, and the keys appropriate for that widget. Blind candidates are named controls from the current AX tree. Sighted candidates are screenshot text/region points plus scrolling. The runner traverses perceived states, tries alternatives, and restores a checkpoint by navigating back to the original entry URL and replaying already-observed actions. No direct navigation to a task destination is generated. Every replay action is revalidated against the persona's current perception, and pointer replays retain jitter.

`maxStates`, `maxCandidatesPerState`, step/time and cognitive budgets bound this search. `PersonaResult.exploration` reports `status`, `states`, `unexplored` and `backtracks`. `unreachable` means no route in the fully explored constrained/perceived state graph, not proof that no human or other assistive technology can use the site. `budget` means the search was censored; untried states/candidates or a drifting checkpoint remain. Guardrails must not treat a deterministic persona's search-budget outcome as evidence of an inaccessible variant. Stochastic rates remain rates of reaching the stated goal within the configured simulation budget; per-sample exploration status is retained for policy decisions. Infrastructure failure remains separate.

Checkpoint restoration requires an HTTP(S) entry URL and a replayable read-only journey. Dynamic state, authentication, irreversible steps and nondeterministic pages can invalidate a checkpoint; this is reported as budget/unknown rather than inventing an unreachable result. Quoted task text can be typed into a perceived control; a keyboard-only persona remains restricted to its specified key set.
