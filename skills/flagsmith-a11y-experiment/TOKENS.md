# Measured agent usage

Measured on 28 November 2026 in one Codex CLI run (dry-run, then a real-TTY local experiment with an authorized **measurement harness** approval, not human judgment). Provider-reported: input 370,897 (cached 355,072), output 782, uncached input + output 16,607. This includes system and tool context, so it is not a SKILL.md-only or model-independent figure. Conversions were **SIMULATED**; the stale flag was deleted.

Reproduce: `npm run selfhost:up` then `npm run skill:measure -- --out artifacts/skill-measure`. It needs an authenticated Codex CLI and full local access (sandboxing blocked Chromium in an earlier, excluded attempt). The meter reads `turn.completed.usage` and verifies last-run.json shows this run's flag with rollout and cleanup. Raw artifacts are gitignored.

`npm run skill:tokens` estimates characters/4 per file; those are not measured usage.
