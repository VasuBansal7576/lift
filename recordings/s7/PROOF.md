# S7 public-site screenshots

20 diverse public targets, serial scans, fresh Playwright contexts, nice priority 15. 16 completed scans: **10 passed, 6 unstable/not judged, 0 combined candidates blocked**. 4 scans deferred/failed. **17 individual candidate operations were rejected** before the final deliverable. Every unjudged result has an empty `spec.ops`; known-unstable untreated controls skip candidate generation. Candidate previews, when any existed before late instability, are confined to the audit browser and restored before closing; none can be approved, exported or served.

Passed scans: 125 → 97 axe rule/node findings in aggregate. Unjudged observations are shown below for transparency and contribute **zero gain in the full 20-target denominator**, never positive gain or an inferred regression. The eval still penalises actual scan failures. Automated findings are not a compliance score.

Previously unstable → judged on the same target set: **1** (https://www.chumbak.com/). The rerun adds early handler observation, known-carousel public pause APIs, and explicit zero-gain/empty-spec handling. These are live sites whose content can vary; this transition count is observational, not proof that every transition was caused solely by freezing. Remaining instability is a real limitation and is prominently withheld, not hidden.



## Site 1: https://www.smashingmagazine.com/

22 → 9 axe findings; **passed**; scan completed 2026-11-28T19:27:18.776Z.

![Before](site-1-before.png)

![After](site-1-after.png)

## Site 2: https://plausible.io/

30 → 19 axe findings; **passed**; scan completed 2026-11-28T19:29:27.373Z.

![Before](site-2-before.png)

![After](site-2-after.png)

## Site 3: https://buffer.com/

2 → 1 axe findings; **passed**; scan completed 2026-11-28T19:29:47.457Z.

![Before](site-3-before.png)

![After](site-3-after.png)

## Site 4: https://www.theguardian.com/international

15 → 15 axe findings; **passed**; scan completed 2026-11-28T19:27:47.422Z.

![Before](site-4-before.png)

![After](site-4-after.png)

## Site 5: https://www.iitb.ac.in/

20 → 20 axe findings; **unstable**; scan completed 2026-11-28T19:26:16.329Z.

![Before](site-5-before.png)

![After](site-5-after.png)

Full local proof: `/Users/vasu/Desktop/lift-ops/proofs/s7/PROOF.md`. Unjudged snapshots show live observations, contribute zero gain and have no servable ops. Rule changes below the fold may not be visible in the viewport screenshots. OCR/secret review: `secret-review.json`.
