# Untreated variability and the scan gate — PR #25

At `9e1c70f`, a synthetic reproduction of the reported pattern **passed** with one approved operation, zero attributed new violations and score −1900: the first load had one existing unnamed role-link, then later untreated loads added 19 more. The new regression test fails on that revision. The follow-up withholds the candidate as **unstable, not judged**, with zero approved operations and score zero.

[Synthetic result comparison](variability-review.png) · [Observed synthetic results](variability-review.json) · [regression test](../../tests/unit/fixer-variability.test.ts).

## What changed at 9e1c70f

S15 changed the final-control-to-candidate axe comparison from **rule + CSS selector** to **rule + actual DOM-node identity**, when both snapshots belong to the same document. Adding a `lang` attribute can change axe's selector spelling for an already failing element; that alone no longer creates a false new violation. Identity lives in a WeakMap without source markup attributes. A new rule on that element, or a replacement element, remains new. Unresolved targets and different documents retain the conservative selector comparison.

`sameAxe`, which compares untreated samples by source/rule/selector, was unchanged. The earlier capture change only expands the existing documented carousel pause API lookup to `.carousel`; JavaScript timers remain live. No control findings are subtracted after evaluating the candidate.

## Answers to the review questions

**Does a finding present in an untreated re-scan get excluded from “new”?** A finding already present on the same node and rule in the **final untreated baseline immediately before application** is treated as baseline-known. A node can be absent from the initial scan but present in that final baseline. There is no later variability-exclusion list.

**Is the untreated re-scan after the patched scan, with matched timing?** No. The production order is:

```text
initial untreated scans + tasks
additional untreated navigations, with a diagnostic repeat if they differ
candidate construction and trial application
clean untreated navigation → finalControl scans
node inventory
apply combined candidate → wait 350 ms → patched scans + tasks
final gate
```

All untreated scans precede the combined candidate. These are bounded stability checks, not a time-matched post-candidate causal experiment. Both main and S15 use the configured navigation settle and between-axe delays, but language analysis adds work and changes elapsed timing. I cannot establish the private site's exact timing or baseline membership without its snapshots.

**Can a patch-caused violation be hidden as variability?** At `9e1c70f`, an unstable page reports `new_violations_introduced=0` because it withholds causal attribution. Its findings remain in the after-scan, `gate.passed=false`, `status=unstable`, and the approved spec is empty. Zero attributed violations therefore never authorises traffic on an unstable page. This could still mislead a reader of the count alone. The follow-up adds `stability.observedNewAxeFindings` and an explicit gate reason retaining the number of observed additions independently of attribution. A newly failing name on an existing node is counted as new on a stable page; beside new live nodes, the complete candidate is withheld.

## Why the negative score was possible

The gate compared the **final untreated baseline** with the candidate, while score compared the **initial scan** with the final scan. The inherited code could observe different early untreated samples and then accept two later matching samples. Those later baselines absorbed the extra nodes, giving zero new findings relative to the final baseline, while the initial-to-final score deteriorated. The same convergence logic was present in main, unchanged by S15; timing differences can affect which samples observe a mutation. This is a mechanism reproduced locally, not proof of the undisclosed private site's exact sequence.

The follow-up takes the conservative option: **any observed untreated axe change stays latched as unstable for the entire evaluation**, even if later samples converge. This covers differences between reloads and between scans within one document, and the shared intra-document check also protects live rechecks. No candidate is generated after known untreated instability; final instability strips every candidate operation. The diagnostic repeat may still run, but cannot restore eligibility. Score is zero for the unstable result.

## Requested regression proof

All cases use real Chromium axe scans, DOM identities, untreated sampling, production task/visual gates and final verdicts. Fixtures are explicitly synthetic. To isolate the scan gate from the runtime's separate name-preservation safeguards, the deliberately faulty name-removing candidate is injected **downstream of runtime guards**. Findings and gate verdicts are not mocked. This does not claim that the runtime permits name removal.

| Case | Observed result |
| --- | --- |
| Untreated reloads add 19 unnamed role-links, then converge | Before: passed, one approved operation, score −1900. After: unstable, zero approved operations, score zero. |
| Independent real timer, without a patch | Nineteen new unnamed role-links; the old link keeps its accessible name. |
| Same timer plus removal of the existing link's name | Twenty observed additions, including `#named`; unstable, zero approved operations, score zero. Attributed metric remains zero, explicitly distinguished from observed additions. |
| Same name-removing candidate, without the timer | One new `aria-command-name` violation; blocked, zero approved operations. |
| In-document insertion followed by two matching axe scans | Still unstable in this audit. A separate later audit of the now-static page can be stable. |

The minimized red run is at **19:11 IST**. Full post-change suite at **19:12:45 IST**: **980 passed, 10 skipped, 104 files** (57.48 seconds), including all four new regression tests. Typecheck and diff checks passed. Original failed/minimized runs and complete synthetic results are retained privately in the S15 proof folder.

This is deliberately more conservative about observed variability. Bounded scans cannot prove the absence of every future mutation or establish which of several simultaneous changes caused a defect. Unknown or moving pages remain withheld rather than receiving an inferred safety approval. No source website, visitor traffic, deployment or merge occurred.


Retained public production replay finished at **19:19 IST** on the same evaluated core files: **11 completed comparisons from 13 attempts, zero repair-count regressions, zero new branch violations, 10 main gates → 11 branch gates**. The original CERN fetch failure and GNU429 remain explicit. Models/OCR were disabled equally, other production gates remained active, and no per-site tuning was used. Compact recheck rows and the evaluated source digest are included in [the evidence JSON](variability-review.json). These public pages are separate from the synthetic fault-injection fixtures and the undisclosed private set.
