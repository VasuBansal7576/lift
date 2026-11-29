# Public-site audit outcomes

20 diverse public targets, serial scans, fresh Playwright contexts, nice priority 15. 16 completed scans: **10 passed, 6 unstable/not judged, 0 combined candidates blocked**. 4 scans deferred/failed. **17 individual candidate operations were rejected** before the final deliverable. Every unjudged result has an empty `spec.ops`; known-unstable untreated controls skip candidate generation.

Candidate previews, when any existed before late instability, are confined to the audit browser and restored before closing; none can be approved, exported or served.

Passed scans: 125 → 97 axe rule/node findings in aggregate. Unjudged observations are shown below for transparency and contribute **zero gain in the full 20-target denominator**, never positive gain or an inferred regression. The eval still penalises actual scan failures. Automated findings are not a compliance score.

Previously unstable → judged on the same target set: **1** (https://www.chumbak.com/). The rerun adds early handler observation, known-carousel public pause APIs, and explicit zero-gain/empty-spec handling. These are live sites whose content can vary; this transition count is observational, not proof that every transition was caused solely by freezing.

Remaining instability is a real limitation and is prominently withheld, not hidden.



## All twenty outcomes

| Target / category | Axe before → observed after | Gate | Servable ops | Rejected ops | Completed UTC |
| --- | ---: | --- | ---: | ---: | --- |
| https://www.gov.uk/ · Government | 2 → 2 | passed | 0 | 0 | 2026-11-28T19:24:54.052Z |
| https://www.usa.gov/ · Government | 3 → 3 | passed | 0 | 0 | 2026-11-28T19:25:22.913Z |
| https://www.india.gov.in/ · Indian government | — | Deferred / failed: Origin did not return successful HTML after read-only browser-UA retry | 0 | — | See eval.json |
| https://pib.gov.in/ · Indian government | — | Deferred / failed: Origin did not return successful HTML after read-only browser-UA retry | 0 | — | See eval.json |
| https://www.mit.edu/ · University | 2 → 2 | passed | 0 | 0 | 2026-11-28T19:25:40.871Z |
| https://www.stanford.edu/ · University | — | Deferred / failed: Origin did not return successful HTML after read-only browser-UA retry | 0 | — | See eval.json |
| https://www.iitb.ac.in/ · Indian university | 20 → 20 | unstable | 0 | 0 | 2026-11-28T19:26:16.329Z |
| https://wordpress.org/news/ · WordPress/blog | 3 → 3 | passed | 0 | 0 | 2026-11-28T19:26:36.121Z |
| https://kottke.org/ · Blog | 366 → 366 | unstable | 0 | 0 | 2026-11-28T19:27:02.506Z |
| https://www.smashingmagazine.com/ · Magazine | 22 → 9 | passed | 13 | 0 | 2026-11-28T19:27:18.776Z |
| https://www.theguardian.com/international · News | 15 → 15 | passed | 47 | 3 | 2026-11-28T19:27:47.422Z |
| https://www.bbc.com/news · News | 1 → 1 | unstable | 0 | 0 | 2026-11-28T19:28:09.307Z |
| https://indianexpress.com/ · Indian news | 11 → 13 | unstable | 0 | 0 | 2026-11-28T19:28:43.283Z |
| https://www.thehindu.com/ · Indian news | 105 → 105 | unstable | 0 | 6 | 2026-11-28T19:29:09.372Z |
| https://plausible.io/ · SaaS | 30 → 19 | passed | 10 | 5 | 2026-11-28T19:29:27.373Z |
| https://buffer.com/ · SaaS | 2 → 1 | passed | 1 | 0 | 2026-11-28T19:29:47.457Z |
| https://posthog.com/ · SaaS | 87 → 87 | unstable | 0 | 0 | 2026-11-28T19:30:16.649Z |
| https://www.allbirds.com/ · Retail/Shopify | 9 → 9 | passed | 3 | 1 | 2026-11-28T19:30:47.545Z |
| https://bombas.com/ · Retail/Shopify | — | Deferred / failed: robots.txt unavailable (429); scan deferred | 0 | — | See eval.json |
| https://www.chumbak.com/ · Indian retail | 37 → 34 | passed | 3 | 2 | 2026-11-28T19:31:30.109Z |

## Site 1: https://www.smashingmagazine.com/

22 → 9 axe findings; **passed**; scan completed 2026-11-28T19:27:18.776Z.

![Before](../../recordings/s7/site-1-before.png)

![After](../../recordings/s7/site-1-after.png)

## Site 2: https://plausible.io/

30 → 19 axe findings; **passed**; scan completed 2026-11-28T19:29:27.373Z.

![Before](../../recordings/s7/site-2-before.png)

![After](../../recordings/s7/site-2-after.png)

## Site 3: https://buffer.com/

2 → 1 axe findings; **passed**; scan completed 2026-11-28T19:29:47.457Z.

![Before](../../recordings/s7/site-3-before.png)

![After](../../recordings/s7/site-3-after.png)

## Site 4: https://www.theguardian.com/international

15 → 15 axe findings; **passed**; scan completed 2026-11-28T19:27:47.422Z.

![Before](../../recordings/s7/site-4-before.png)

![After](../../recordings/s7/site-4-after.png)

## Site 5: https://www.iitb.ac.in/

20 → 20 axe findings; **unstable**; scan completed 2026-11-28T19:26:16.329Z.

![Before](../../recordings/s7/site-5-before.png)

![After](../../recordings/s7/site-5-after.png)

Unjudged snapshots show live observations, contribute zero gain and have no servable ops. Rule changes below the fold may not be visible in the viewport screenshots. OCR/secret review: [media review](../../recordings/s7/secret-review.json).



An additional five-site integration check passed Smashing Magazine (22→9), Plausible (30→19), Buffer (2→1) and the Guardian (15→15). Chumbak was unstable again, with an empty spec and zero gain. This limits causal interpretation of live-site transitions.

[Evidence index](README.md).
