# L3 detector tuning (hill-climbing)

`runtime/l3-config.json` was tuned by greedy coordinate hill-climbing (57 evaluations, one parameter at a time,
×0.8 / ×1.25 steps) on two SIMULATED training corpora (`npm run l3:traces -- --seed 4180|2001 --count 16`).
Hard constraints on every candidate: false-positive rate 0, flap count 0, no slower entry.
The result was then checked once on a separate held-out corpus generated from a seed the tuner never saw.

| Metric | Before | After (held-out) |
| --- | --- | --- |
| Score | 89.96 | **93.59** |
| Recall: overload | 0.939 | 0.949 |
| Recall: reading difficulty | 0.940 | 0.950 |
| Recall: motor difficulty | 0.922 | 0.937 |
| Recall: time pressure | 0.935 | 0.945 |
| Recall: lost / memory | 0.815 | **0.951** |
| Recall: form struggle | 0.846 | **0.884** |
| False-positive rate | 0 | 0 |
| Flap count | 0 | 0 |
| Time to enter | 2.66 s | 1.74 s |
| Time to exit (return to normal) | 14.4 s | 10.3 s |

Changed parameters: `weights.lost_memory.hesitation` 0.45→0.563, `weights.form_struggle.backspace` 0.7→0.875,
`weights.motor_difficulty.jitter` 0.8→1.0, `signals.jitterTurns` 18→14, `hysteresis.enterHoldMs` 1500→1200,
`hysteresis.exitThreshold` 0.38→0.475, `hysteresis.exitHoldMs` 8000→6400.

**Limits.** All traces are SIMULATED and come from the same generator, so the held-out check guards against
over-fitting to particular seeds, not against the generator's own assumptions about behaviour. These numbers are
tuning evidence, not evidence about real people.
