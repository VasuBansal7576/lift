# Fixture experiment methodology

Historical fleet evidence; all conversions are **SIMULATED**. The live-URL scanner is a separate path documented in [fixer.md](fixer.md).


Eight fixture sites (checkout, signup, pricing, newsletter, donate, booking, login, search). Each has 3–6 real WCAG barriers in control (`data-barrier` markers; axe-core on checkout control). Treatment is the same page with those barriers fixed. Mouse users still convert in control; the lift is accessibility, not a new offer.

**Personas (assumption, not data):** mouse 70%, keyboard 10%, screen-reader 10%, low-vision 10% (`LIFT_PERSONA_MIX`). Blocked personas convert 0% in control; mouse users are never blocked. Expected lift by construction is about `1/(1 − blocked share) − 1` (**+42.9% at 30% blocked**, **+25% at 20%**). Each dashboard row shows observed lift next to that expected value. The size of the lift is set by the assumed mix and which personas each barrier blocks.

**Low-vision / contrast-threshold persona:** 200% zoom is a realism step. The outcome is decided by the WCAG 4.5:1 contrast threshold on computed colours. Unparsed colours throw; translucent colours are composited or rejected.

**Horizon:** one look at a pre-registered n. Fleet uses **~200/arm (400/site)**; single-site default is **300/arm**. Lift’s own floors (not Flagsmith’s) are 50 identities and 5 conversions per arm before `chance_to_win` is treated as a decision. `LIFT_CONTINUE_UNTIL=true` is optional stopping and is off by default because peeking inflates false positives.

**Ingestion:** a Flagsmith snapshot is used only when **each arm’s n exactly matches the local visit log**. `as_of` after traffic is not enough. If the warehouse is still short, the dashboard says **awaiting ingestion** and Lift does not complete.

**Headline:** unweighted median of per-site relative lifts on the **7 real fixes**, source `lift_median_of_flagsmith_lifts`. Pricing is excluded as a designed-to-lose `pull_to_control` pipeline check (60% of treatment conversions dropped by construction; `frictionKeepRate: 0.4` is P(keep); expected −50%). Pooled lift is a sensitivity check, not the headline. Change the `HEADLINE_INCLUDE_DESIGNED_TO_LOSE` constant in [`shared/aggregate.ts`](../shared/aggregate.ts) to true to count all 8. Eight separate tests at 95% with **no multiple-testing correction**.

**Provenance:** every site doc has `producedBy` (`fleet` \| `snapshot` \| `reused` \| `experiment` \| `rebuild`). The fleet aggregate keeps `dataCommitSha` (the HEAD commit when the live run started) separate from `aggregationCommitSha`.

**Bots vs live:** bots get a variant from the Node SDK, then the page is forced with `?lift_variant=` so they exercise the enrolled HTML. Footer says **URL override (no Flagsmith)** in that case. Live humans are assigned by the JS SDK with no query override. `?lift_bot=1&lift_identity=` is loopback-only unless `LIFT_ALLOW_BOT_OVERRIDE=true`. When that env var is the string `true`, the site servers overlay `allowBotOverride: true` onto the served `/config.json` and the in-page identity code reads it from config (so the query override works off loopback in the browser as well). The traffic runner also fails loudly if `LIFT_SITE_URL` is not loopback and that flag is unset.

## Limitations / what's simulated

- **Bots, not humans.** Every result surface says SIMULATED. This is a pipeline demonstration, not evidence about real users.
- **Persona mix is assumed**, not measured traffic.
- **Wins are built in** for the real-fix sites: blocked personas convert 0% in control. Pricing is **designed to lose**.
- Each site has one bundled `<site>_a11y` experiment; per-barrier flags are wired but are not separate experiments.
- The legacy fixture scanner reads `data-barrier` markers. The newer live-URL auditor uses rendered pages; see [fixer.md](fixer.md).
- Completing from local math requires `LIFT_ALLOW_LOCAL_DECISION=true` and is labelled everywhere.
- Abandoned experiment IDs are 615, 617, 620, 622, 623, and the unused IDs in 626–651: 626, 627, 628, 629, 630, 631, 633, 634, 636, 638, 639, 641, 643, 645, 646, 648, 649 and 650. The cause of those gaps is unknown. Current dashboard experiments in that range are 632, 635, 637, 640, 642, 644, 647 and 651. Superseded experiment IDs are 586, 593, 605, 613, 614, 616, 618, 619, 621, 624 and 625.

