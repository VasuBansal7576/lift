<!-- S14 JUDGE PATH START -->
## Judge path

1. **[Try it live](https://vasubansal7576.github.io/lift/demo/)** — about **30 seconds**. Open Judge mode, consent, then compare Lift off / Lift on. The link becomes available when this PR is merged and the existing Pages workflow succeeds.
2. **[Watch the demo film](recordings/s14/live-demo.webm)** — **under 3 minutes**. A continuous local build walkthrough with real Flagsmith Cloud evaluations; SIMULATED demo, no purchase.
3. **Run locally: `npm run demo`** — one command after cloning, with Node 22+. It installs dependencies if needed and opens a server at **http://127.0.0.1:4440/demo/**. No keys are required: absent local credentials, the panel clearly labels its LOCAL / OFFLINE flag provider. With a public client key in `~/.config/lift/lift.env`, it uses real Flagsmith Cloud. Stop with Ctrl+C.

<!-- S14 JUDGE PATH END -->

# Lift

Hackathon entry for WeMakeDevs Toggle Wars (Flagsmith), **Test Something Real** track.

Lift ships WCAG fixes behind Flagsmith flags, A/B tests them as native Flagsmith Experiments on simulated conversion traffic, and lets Flagsmith’s own `chance_to_win` decide whether to roll the fix out or pull it. The agent does not pick a winner in application code: it completes the experiment through the Flagsmith Admin API (`rollout_decision`) and then checks that new identities see the winning arm.

**Live result (SIMULATED):** **32.2% median** conversion lift across **7 real accessibility fixes** (IQR 31.0% to 50.5%; range 29.2% to 56.1%; assumed mix 70/10/10/10). Pricing is a designed-to-lose pipeline check, shown separately. [Dashboard](https://vasubansal7576.github.io/lift/). [Demo script](docs/demo-script.md) · [Submission draft](docs/submission.md)

> **All traffic is simulated.** Playwright bots complete each site’s conversion flow. Numbers on the dashboard, identity traits, and this README are labelled **SIMULATED**. This demonstrates the Flagsmith pipeline; it is not evidence about real users. Current fleet experiments: **632, 635, 637, 640, 642, 644, 647, 651**.

## Architecture

```mermaid
flowchart LR
  Agent[Lift agent] --> Barriers[Per-barrier flags]
  Agent --> Exp["per-site a11y experiment"]
  Barriers --> Site[Demo site]
  Exp --> Site
  Site --> Traffic[Persona traffic]
  Traffic --> Events["trackEvent / flushEvents"]
  Events --> WH[Flagsmith warehouse]
  WH --> Results["Experiments results / chance_to_win"]
  Results --> Complete["POST complete / rollout_decision"]
  Complete --> Verify[20-identity verification]
```

The agent scans fixture HTML, creates Flagsmith flags and a multivariate experiment, sends persona bots whose variant comes from the Node SDK, records conversions as Flagsmith events, waits for warehouse ingestion, reads Flagsmith results, completes the experiment, and verifies the environment default.

## How Flagsmith is used

Flagsmith is the mechanism: assignment, exposure, conversion, inference, and rollout all go through Flagsmith APIs and SDKs. Lift’s local Beta-Binomial math is labelled `local_bayesian` and **does not complete** an experiment unless `LIFT_ALLOW_LOCAL_DECISION=true`.

Designed against [Flagsmith Experimentation](https://docs.flagsmith.com/experimentation) and the [coding-agent setup prompt](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent).

| Feature | What Lift calls | Why it matters |
|---------|-----------------|----------------|
| **Multivariate flags** | `POST /projects/{id}/features/` with `type: MULTIVARIATE`; keyed variant `treatment` via `mv-options` | Each site’s bundled experiment is `<site>_a11y` (`control` vs `treatment`). Per-barrier flags (`hover_menu`, `unlabeled_icon`, …) are separate multivariate flags the page also reads. |
| **Identities + traits** | Node SDK assignment (`assignVariant`): `getExperimentFlag` / `trackEvent` with `simulated`, `persona`, `converted` (on success), and `site`. Enrollment probe uses `getIdentityFlags` (no `persona`). Browser JS SDK: init traits `simulated: false` and `site`; `converted` on success. | Every visitor is a Flagsmith identity. Bot traits mark simulated traffic so warehouse rows are honest; live browsers set `simulated: false`. **Segments are not used for targeting**; the experiment rollout is 50/50 on the multivariate flag. |
| **JS SDK (live humans)** | `@flagsmith/flagsmith@12.4.0` from jsDelivr; `getExperimentFlag`, `trackEvent`, `flushEvents` | A real browser loads the environment document and buckets on the experiment flag. `?lift_variant=` is ignored unless the server overlays `allowMock: true` in memory. |
| **Node SDK local evaluation** | `@flagsmith/nodejs` `enableLocalEvaluation: true` | Playwright bots do **not** hit the Flags API per visitor. One environment document (~1–2 GETs/site) assigns variants locally. That keeps the 50k/month free budget (fleet estimate ~264 HTTP calls). |
| **Events** | `trackEvent` + `flushEvents` to `https://events.api.flagsmith.com/` | Conversions are Flagsmith metric events (`checkout_completed`, …), not a side-channel. Enrollment probe uses `enableEvents: false` so visitor #0 does not fake an exposure. |
| **Warehouse** | `GET/POST /environments/{key}/warehouse-connections/`; `test-warehouse-connection`; `warehouse_type: flagsmith` on cloud | Experiments cannot be created until a warehouse is **Connected**. Bootstrap creates the managed Flagsmith warehouse on the free cloud tier and pings it. Self-host uses `warehouse_type: postgres` + `config.source: flagsmith_database`. |
| **Metrics** | `GET/POST /environments/{key}/experiment-metrics/` | One occurrence metric per site, bound to the conversion event. Flagsmith aggregates n/sum per arm. |
| **Experiments create / start** | `POST /environments/{key}/experiments/`; `POST .../experiments/{id}/start/` | Native Flagsmith Experiment on the bundled flag, 50/50 rollout, metric direction `increase`. |
| **Experiments results** | `GET/POST .../experiments/{id}/results/` and `.../results/refresh/` | Lift decides only on Flagsmith `chance_to_win` (plus CI, n/sum, SRM). Refresh is at most once per 5 minutes; Lift polls with backoff. |
| **Experiments complete** | `POST .../experiments/{id}/complete/` then `GET` to assert `rollout_decision` | `rollout_treatment` → `rollout_decision: variant`; `pull_to_control` → `control`. The winner is Flagsmith’s, not a local if-statement. |
| **v2 feature versioning** | `PATCH /api/__future__/environments/{key}/features/{id}/` (`environment_default` unicode then string); fallback `PATCH /features/featurestates/` | After complete, Lift sets the environment default so new identities get the winning arm. Cloud Development uses v2 versioning. |
| **Admin API keys** | Organisation token `Authorization: Api-Key …`; **client** environment key (public, in `config.json`); **server-side** environment key (secret, local eval) | Three keys, three jobs: manage experiments, bucket browsers, evaluate bots. `sites/*/config.json` is gitignored; the Development client key is in git history and is public-by-design. |

**Self-host gap:** native Experiments exist on OSS (`EXPERIMENTATION_ENABLED=true`). The missing piece on compose is the **managed warehouse**. If status is not Connected, bootstrap warns and prints how to click **Send your first event**.

## Quick start (Flagsmith cloud, free tier)

Needs a Flagsmith account on [app.flagsmith.com](https://app.flagsmith.com) (free plan is enough: multivariate flags, identities, events, managed warehouse, Experiments). Org **Lift** (`42178`), project **Lift** (`56470`) is the live demo; you can use your own org.

1. Create an **Organisation API token** (Organisation Settings → API Access).
2. Copy the Development **client** key and **server-side** key.
3. Environment Settings → Warehouse → enable **Flagsmith**. If status is Pending Connection, click **Send your first event**.
4. Copy `.env.example` to `.env` and fill `FLAGSMITH_ADMIN_API_TOKEN`, `FLAGSMITH_ENVIRONMENT_KEY`, `FLAGSMITH_SERVER_KEY`. For cloud:

   ```bash
   FLAGSMITH_API_URL=https://edge.api.flagsmith.com/api/v1/
   FLAGSMITH_ADMIN_API_URL=https://api.flagsmith.com/api/v1/
   FLAGSMITH_EVENTS_URL=https://events.api.flagsmith.com/
   FLAGSMITH_DASHBOARD_URL=https://app.flagsmith.com
   ```

5. Install and (optional) run tests:

   ```bash
   npm install
   npx playwright install chromium
   npm run typecheck
   npm run test:unit
   npm run test:e2e
   ```

6. `npm run bootstrap` — creates flags, warehouse, metric, experiment, and starts it.
7. `npm run fleet` — eight sites, 400 identities each (~200/arm), one look, complete via Flagsmith. Or `npm run experiment` for one site (`LIFT_SITE=checkout`).
8. `npm run site -- --allow-mock` — demo pages at http://127.0.0.1:4174 (honours `?lift_variant=` for keyboard walkthroughs).
9. `npm run dashboard` — local results at http://127.0.0.1:4173. Live copy: https://vasubansal7576.github.io/lift/

Self-host instead: `npm run flagsmith:up`, create the first user, enable Warehouse → Flagsmith database, then the same bootstrap/experiment commands.

| Script | What it does |
|--------|----------------|
| `npm run bootstrap` | Management API: flags, warehouse, metric, experiment, start |
| `npm run fleet` | Sequential fixed-horizon run of every site, then `dashboard/results.json` |
| `npm run fleet:rebuild` | Re-aggregate from `dashboard/sites/*.json` (no traffic) |
| `npm run experiment` | One site end to end; rebuilds the fleet aggregate (`producedBy: experiment`) |
| `npm run site -- --allow-mock` | Serve fixtures at :4174 |
| `npm run dashboard` | Serve `dashboard/` at :4173 |
| `npm run decide` | Poll Flagsmith results; complete if `source=flagsmith` |
| `npm run scan` | Fixture scan for `data-barrier` markers |
| `npm run traffic` | Seeded persona bots + local eval + events |
| `npm run verify:pull` | Recorded complete-to-control probe |
| `npx tsx agent/src/snapshot.ts` | Re-read a completed experiment without sending traffic |

CI runs typecheck, unit, and Playwright on `main` and `lift/**`. E2E uses `tsx scripts/serve-site.ts --allow-mock`.

## Methodology

Eight fixture sites (checkout, signup, pricing, newsletter, donate, booking, login, search). Each has 3–6 real WCAG barriers in control (`data-barrier` markers; axe-core on checkout control). Treatment is the same page with those barriers fixed. Mouse users still convert in control; the lift is accessibility, not a new offer.

**Personas (assumption, not data):** mouse 70%, keyboard 10%, screen-reader 10%, low-vision 10% (`LIFT_PERSONA_MIX`). Blocked personas convert 0% in control; mouse users are never blocked. Expected lift by construction is about `1/(1 − blocked share) − 1` (**+42.9% at 30% blocked**, **+25% at 20%**). Each dashboard row shows observed lift next to that expected value. The size of the lift is set by the assumed mix and which personas each barrier blocks.

**Low-vision / contrast-threshold persona:** 200% zoom is a realism step. The outcome is decided by the WCAG 4.5:1 contrast threshold on computed colours. Unparsed colours throw; translucent colours are composited or rejected.

**Horizon:** one look at a pre-registered n. Fleet uses **~200/arm (400/site)**; single-site default is **300/arm**. Lift’s own floors (not Flagsmith’s) are 50 identities and 5 conversions per arm before `chance_to_win` is treated as a decision. `LIFT_CONTINUE_UNTIL=true` is optional stopping and is off by default because peeking inflates false positives.

**Ingestion:** a Flagsmith snapshot is used only when **each arm’s n exactly matches the local visit log**. `as_of` after traffic is not enough. If the warehouse is still short, the dashboard says **awaiting ingestion** and Lift does not complete.

**Headline:** unweighted median of per-site relative lifts on the **7 real fixes**, source `lift_median_of_flagsmith_lifts`. Pricing is excluded as a designed-to-lose `pull_to_control` pipeline check (60% of treatment conversions dropped by construction; `frictionKeepRate: 0.4` is P(keep); expected −50%). Pooled lift is a sensitivity check, not the headline. Change the `HEADLINE_INCLUDE_DESIGNED_TO_LOSE` constant in `shared/aggregate.ts` to true to count all 8. Eight separate tests at 95% with **no multiple-testing correction**.

**Provenance:** every site doc has `producedBy` (`fleet` \| `snapshot` \| `reused` \| `experiment` \| `rebuild`). The fleet aggregate keeps `dataCommitSha` (the HEAD commit when the live run started) separate from `aggregationCommitSha`.

**Bots vs live:** bots get a variant from the Node SDK, then the page is forced with `?lift_variant=` so they exercise the enrolled HTML. Footer says **URL override (no Flagsmith)** in that case. Live humans are assigned by the JS SDK with no query override. `?lift_bot=1&lift_identity=` is loopback-only unless `LIFT_ALLOW_BOT_OVERRIDE=true`. When that env var is the string `true`, the site servers overlay `allowBotOverride: true` onto the served `/config.json` and the in-page identity code reads it from config (so the query override works off loopback in the browser as well). The traffic runner also fails loudly if `LIFT_SITE_URL` is not loopback and that flag is unset.

## Limitations / what's simulated

- **Bots, not humans.** Every result surface says SIMULATED. This is a pipeline demonstration, not evidence about real users.
- **Persona mix is assumed**, not measured traffic.
- **Wins are built in** for the real-fix sites: blocked personas convert 0% in control. Pricing is **designed to lose**.
- Each site has one bundled `<site>_a11y` experiment; per-barrier flags are wired but are not separate experiments.
- The scanner reads `data-barrier` markers in fixture HTML. It does not crawl unknown sites.
- Completing from local math requires `LIFT_ALLOW_LOCAL_DECISION=true` and is labelled everywhere.
- Abandoned experiment IDs are 615, 617, 620, 622, 623, and the unused IDs in 626–651: 626, 627, 628, 629, 630, 631, 633, 634, 636, 638, 639, 641, 643, 645, 646, 648, 649 and 650. The cause of those gaps is unknown. Current dashboard experiments in that range are 632, 635, 637, 640, 642, 644, 647 and 651. Superseded experiment IDs are 586, 593, 605, 613, 614, 616, 618, 619, 621, 624 and 625.

## Layer 3 (Cognitive Overload Balancer)

On-device stress scoring writes one identity trait, `overstimulated` (not `is_sensory_safe`). Flagsmith segment `sensory_safe` uses the rule **overstimulated Exactly Matches true** and enables flag `l3_sensory_safe`. See [docs/l3.md](docs/l3.md). Bootstrap is idempotent: it updates that segment in place and does not create duplicates.

## Credit

Lift’s barrier catalogue and persona idea follow [curbcut](https://github.com/VasuBansal7576/curbcut), which repairs accessibility barriers on live sites from the outside and proves them with Kane CLI. Lift is the Flagsmith-experiment half of that story: the same class of WCAG fixes, shipped as flags and tested on conversions.

## License

[MIT](LICENSE) © 2026 VasuBansal7576

### T3: reusable self-hosted integration; T4: packaged skill

`npm run selfhost:up` starts pinned OSS Flagsmith at `127.0.0.1:8000` and bootstraps its experiment warehouse. Run `npm run selfhost:dashboard -- --port 4121` for Lift's flags/results dashboard, and `npm run selfhost:edge -- --apply` for the configurable local Worker starter with a served-page axe gate. Credentials are generated into the private central Lift env file, never tracked config. See [selfhost/README.md](selfhost/README.md) for ports, reuse and safety.

The [Flagsmith Agent Skill](skills/flagsmith-a11y-experiment/SKILL.md) uses the official CLI for its complete job: dry-run, keyed flag, served gate, experiment, simulated events, real results, exact TTY approval and stale cleanup. [TOKENS.md](skills/flagsmith-a11y-experiment/TOKENS.md) reports measured full-agent usage. [Fresh proof clips](recordings/t3-t4/README.md) disclose automated approval in the recording demonstration.

## Scan a live URL (S2)

`npm run scan -- https://example.org/path` runs the generic Playwright/axe scanner, prepares guarded declarative repairs, and re-scans. Open its local owner report to approve or undo a dedicated Flagsmith rollout, or export approved repairs to source. See [the any-URL guide](docs/fixer.md), [proof ledger](docs/evidence/s2/PROOF.md), and `npm run eval:fixer -- --config fixer/config.json --targets docs/evidence/s2/targets.txt`. No public deployment is needed.

<!-- S14 DEMO DETAILS START -->
## Live demo architecture

```mermaid
flowchart LR
  Visitor --> Edge[Edge Worker · L1 production path]
  Edge --> Flagsmith[Flagsmith · visitor flag decision]
  Flagsmith --> Runtime[Lift runtime · reversible repairs]
  L2[L2 · gated variant evolution] --> Flagsmith
  L3[L3 · consent and coarse need state] --> Flagsmith
  Guardrail[Guardrail · per-need checks + human approval] --> L2
  Pages[GitHub Pages demo · static fixture] --> Flagsmith
  Pages --> Runtime
```

The public demo is a static client-runtime demonstration, with no Worker or Admin API running in the browser. It reuses the Northline checkout fixture and declarative repair runtime. Its dedicated `lift_s14_simulated_demo` flag assigns a sticky identity to control/treatment. Comparison buttons send `lift_s14_mode` to dedicated Flagsmith segment rules; the UI displays the actual returned flag, applied variant and SIMULATED exposure status. The separate `lift_s14_simulated_calm` flag controls a consented manual L3 trigger. Raw form values stay in the browser. The top readout includes a hashed visitor label, returned variant, original evaluation time and sent/queued exposure state. Per-visitor session caching reuses each comparison for five minutes without new evaluation or exposure requests. Any request failure clears the cache and restores the original; HTTP 429 is identified as a rate-limit/quota response with a 60-second retry cooldown (30 seconds for other failures).

## Before → after numbers

| Measured on this exact demo checkout | Before | After | Evidence |
| --- | ---: | ---: | --- |
| axe violation rules, checkout visible | 3 | 0 | [Build gate evidence](demo/live/audio/evidence.json); [actual before tree](demo/live/audio/before.txt), [after tree](demo/live/audio/after.txt) |

These are fixture measurements, not results about disabled users. The audio is generated at build time from those real Chromium accessibility trees using local speech synthesis, not a screen-reader recording. Audio uses `preload="metadata"` so durations appear before playback; the first paint does not wait for Flagsmith. X-ray outlines and before/after tags are aria-hidden, and the build verifies that enabling them leaves the shop’s accessibility tree unchanged. A fresh local tab under Fast 3G emulation painted in **1.296 seconds** against a 10-second target ([measurement](recordings/s14/cold-paint.json)); public Pages performance still needs an after-merge check.

## Limits & guardrails

- All demo flags, identities and events are **SIMULATED**. Manual comparisons do not establish a winning arm, conversion lift or statistical significance. No payment or purchase occurs; use invented values only.
- No compliance claim. axe catches a subset of barriers; keyboard checks and tree narration do not replace disabled-user testing.
- Human approval governs production flag changes and rollouts. This demo only changes visitor traits on dedicated demo flags. Admin credentials stay local; the public bundle contains only a client environment key.
- Fail-open: consent is required before any Cloud evaluation. Missing/invalid/unreachable Flagsmith restores the original shop. Undo reverses repairs and calm mode; Stop clears demo consent. Previously created Cloud identity data is not deleted by stopping.
- L3 here is a consented manual demonstration using the existing response module, not passive disability inference. Only a coarse boolean goes to Flagsmith.
- Cached lookups expire after five minutes and retain the original evaluation time. There is no background polling: an open page keeps its applied view until another comparison, reload or Undo. Any observed HTTP/network failure invalidates prior choices and fails open.
- Public availability and public-host performance must be verified after the orchestrator merges. The PR build uploads an artifact; only main deploys to Pages. After the main deployment succeeds, run `npm run demo:verify-live` and open a fresh tab to verify Cloud, audio and Undo. Recheck the live URL within 24 hours of submission.

Reproduce the public artifact: `npm ci && npm run demo:build && npm run demo:audio && npm run demo:scan && npm run test:demo` (Chromium and `espeak-ng` required for the build-time gate/audio job). The local one-command launcher uses the committed narration and does not require Chromium or speech tools. Full proof: [S14 evidence](recordings/s14/README.md).
<!-- S14 DEMO DETAILS END -->

### Repairs in the page's language

Missing document language affected **13.5% of home pages** in the [WebAIM Million 2026](https://webaim.org/projects/million/)—one of its six most common error types. Lift now uses local GlotLID identification, with labelled CLD3/franc fallbacks, to propose missing or wrong language declarations and identify foreign-language blocks. Generated names and descriptions must match the element language; uncertain output remains unfixed. Coverage is finite, and short/mixed-language text can require owner review.

[Language repairs, meaning checks, native voices and evaluation](docs/languages.md) documents the model licences, installation, tunables and limitations. Run `npm run eval:languages -- --config fixer/languages/config.json --targets fixer/languages/targets.json`. The passport and browser L3 evaluations can send a coarse transient `lift_lang` trait; sharing the passport's preferences remains opt-in.

## Instant public-URL review (S11)

Run `npm run instant` and open the printed local URL. Scans stream automated findings separately from heuristic review suggestions, then show the full safety-gate verdict. On macOS, **Hear your page** plays synthetic speech from Chromium's real accessibility tree, with downloadable audio/transcripts and an amplitude waveform. It is not a real screen reader or compliance certification. `npm run instant -- --controls` connects the existing guarded Flagsmith Approve/Undo controls; a plain local preview configures no traffic.

CLI: `npm run lift -- scan https://example.com --hear --out artifacts/review` (`--record` adds audit footage). The optional structural template library defaults off (learning also off); enable it explicitly to evaluate reuse. The same gate still runs on every newly bound template. `fixer/config.json` contains timing/model/library tunables; `npm run --silent eval:s11 -- --config <file> --targets <file>` emits the JSON score. See [measured speed evidence](docs/evidence/s11-speed.md), [frozen library evaluation](docs/evidence/s11-fingerprints.md) and [native delivery proof](docs/evidence/s11-native.md).

`npm run lift -- native <result.json> --out artifacts/native` prepares and separately gates an HTMLRewriter bundle for supported declarative repairs, including JavaScript-disabled checks. `lift edge` uses a successful attached native bundle locally. Unsupported or changed input fails open; guard-dependent/dynamic CSS stays on the ordinary client route. Native warm-delivery timings are distinct from a new URL's scan and gate.
