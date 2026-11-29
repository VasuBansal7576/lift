# Layer 1 fixer tuning: hill-climb run

This records a short hill-climb of the Layer 1 tunables in `fixer/config.json`. The result is **no change**.
No candidate met the acceptance rule, so `fixer/config.json` is unchanged on this branch.

## Setup

- Eval: `npm run --silent eval:fixer -- --config <file> --targets <file>`, run in four chunks of five pages.
  Chunk scores were combined by page count.
- Training set: 20 public pages, 8 Indian (government, university, news and a Hindi news site), plus government,
  education, CMS-built, shop and standards sites. None is a W3C BAD sample, an MIT site, or a site named as held
  out in the repository's evidence.
- Gemini was enabled with the default model. Local vision and OCR were left at their defaults.
- Acceptance: a candidate must have `new_violations_introduced` at 0 and must not raise gate failures.

Six pages in the first baseline failed to fetch (a bot wall, a navigation error, and a private-address refusal).
They were swapped for public pages before any tuning. The set was then frozen.

## Curve

| Run | Score | New violations | Gate failures | Unstable, not judged | Scan failures | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline, first set (superseded) | −26.85 | 2 | 1 | 6 | 6 | Set changed; not comparable |
| Baseline, frozen set | −7.95 | 9 | 3 | 6 | 2 | Reference |
| `keyboardRepairLimit` 5 → 2 | −6.64 | 6 | 3 | 7 | 2 | Not accepted: new violations not 0 |

## What this does and does not show

The candidate scored higher and reduced new violations, but it did not reach zero, so it fails the rule. The
remaining new violations sit on three pages: `kerala.gov.in` (6), `cam.ac.uk` (2) and `microsoft.com` (1). The
candidate also left more pages unstable, which is why its score is less reliable than its raw number suggests.

Two training pages are environmental, not tunable: one timed out and one refused a private-address request. Both
count against the score no matter what the tuner does.

I did not change the penalty weights (`newViolationPenalty`, `visualPenalty`) to make a candidate pass. That would
move the metric rather than the fixer.

The tuning run stopped at this point because the captain asked for a wrap-up. It did not use the full budget of
12 iterations. The next candidates would be `rules.keyboard`, `maxPatches` and `focusMinContrast`, each tested
alone.

## Limits

This is a small run on 20 public pages, with two pages excluded by the environment. Live pages change between runs,
so differences of a point or two are not meaningful. The result shows what the tuner could move on this set. It
does not show that the fixer works for disabled people. The orchestrator's private holdout is the check that
matters for any tuned config.
