# Flagsmith experiment skill

An accessibility report does not deliver a tested repair. This [Agent Skill](../skills/flagsmith-a11y-experiment/SKILL.md) takes a coding agent through a gated Flagsmith experiment, pauses for exact TTY approval and cleans only its recorded stale flag.

Install the repository dependencies and Playwright Chromium, then start your [self-hosted instance](self-host.md). Run from the repository root:

```sh
npm run skill:a11y
npm run skill:a11y -- --apply --start --flag my_a11y_demo
```

The first command is a dry run; exit 3 means waiting. The second gates the served checkout, creates a real experiment and sends SIMULATED SDK task events. A fresh result check and exact `APPROVE <id>` at `/dev/tty` precede completion and allocation verification. The recording uses a disclosed harness stand-in, not human judgment. Another site needs its own spec and served task gate. Remote and production mutations have explicit guards; no TTY means no rollout.

## Measured usage


Measured on 28 November 2026 in one Codex CLI run (dry-run, then a real-TTY local experiment with an authorized **measurement harness** approval, not human judgment). Provider-reported: input 370,897 (cached 355,072), output 782, uncached input + output 16,607. This includes system and tool context, so it is not a SKILL.md-only or model-independent figure. Conversions were **SIMULATED**; the stale flag was deleted.

Reproduce: `npm run selfhost:up` then `npm run skill:measure -- --out artifacts/skill-measure`. It needs an authenticated Codex CLI and full local access (sandboxing blocked Chromium in an earlier, excluded attempt). The meter reads `turn.completed.usage` and verifies last-run.json shows this run's flag with rollout and cleanup. Raw artifacts are gitignored.

`npm run skill:tokens` estimates characters/4 per file; those are not measured usage.

The [PR #16 comparison](https://github.com/VasuBansal7576/lift/pull/16) reduced the skill-file footprint 18.8%. That estimate is separate from the full agent usage above. [Workflow and evidence](evidence/README.md#self-hosting-and-the-agent-skill).
