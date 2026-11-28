# Measured coding-agent job (2026-11-28)

A fresh Codex CLI agent read this skill, ran its default dry-run, then its complete
CLI-backed local experiment in a real TTY, read Flagsmith results, typed the
explicitly authorized **measurement harness** approval, rolled out treatment,
and verified stale-flag cleanup. That approval is not evidence of human judgment.

| Provider-reported field | Tokens |
| --- | ---: |
| Input, including cached input across all turns | 370,897 |
| Cached input (included above) | 355,072 |
| Uncached input (difference) | 15,825 |
| Output | 782 |
| Uncached input + output | 16,607 |

This includes the coding agent's system/tool context and tool results, not just
SKILL.md. It is one run, not a model-independent benchmark or a price estimate.
The workflow used **SIMULATED** conversions: experiment 6, treatment chance to win
99.915%, rollout 100%, stale flag `lift_a11y_stale_1795886387688` deleted.

## Reproduce

```bash
npm run selfhost:up
npm run skill:measure -- --out artifacts/skill-measure
```

Requires an authenticated Codex CLI. The measurement command executes a bounded
coding-agent job with full local filesystem/network access because macOS sandboxing
prevented Chromium from starting in the first attempt. It never changes Codex
configuration. Read `artifacts/skill-measure/prompt.txt` to see the full task.
`agent.jsonl` contains actual CLI events. The meter reads `turn.completed.usage`,
then verifies that last-run.json names this run's unique flag and records successful
rollout and cleanup. Missing usage or an incomplete job fails the measurement.
Raw artifacts are gitignored; only this summary belongs in the skill package.

An earlier sandboxed attempt stopped after a Chromium permission error and is
**excluded** from the successful-job figures above. It was not a completed job.

`npm run skill:tokens` separately estimates file sizes as characters/4. Those
estimates are not measured agent usage. The entrypoint discloses workflow/API
references only when needed; scripts are executed without loading their source.
