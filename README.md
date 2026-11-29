<!-- S14 JUDGE PATH START -->
## Judge path

1. **[Try it live](https://vasubansal7576.github.io/lift/demo/)** — about **30 seconds**. Open Judge mode, consent, then compare Lift off / Lift on. The public demo is live; its separate proof ledger records the Cloud and event checks.
2. **[Watch the launch film](recordings/launch/lift-launch-v2-review.mp4)** — **2:59**. Real checkout barriers, repair previews, Persona Panel and Flagsmith Guardrail; simulated evidence is labelled. [Captions](recordings/launch/lift-launch-v2.vtt) · [Audio-described transcript](recordings/launch/lift-launch-v2-transcript.txt) · [Continuous demo walkthrough](recordings/s14/live-demo.webm).
3. **Run locally: `npm run demo`** — one command after cloning, with Node 22+. It installs dependencies if needed and opens a server at **http://127.0.0.1:4440/demo/**. No keys are required: absent local credentials, the panel clearly labels its LOCAL / OFFLINE flag provider. With a public client key in `~/.config/lift/lift.env`, it uses real Flagsmith Cloud. Stop with Ctrl+C.

<!-- S14 JUDGE PATH END -->

# Lift

Lift repairs barriers on existing websites, uses Flagsmith to test what helps, and keeps owners and visitors in control with approval and Undo.

For people using screen readers, keyboards, magnification or larger targets, and people who need calmer pages. For site owners who need a reviewable first step without rewriting their site.

## See it in 30 seconds

[Watch the launch film](recordings/launch/lift-launch-v2-review.mp4): hear the barrier, see a repaired preview, and watch Flagsmith protect a keyboard user with the Guardrail. [Captions](recordings/launch/lift-launch-v2.vtt) · [Audio-described transcript](recordings/launch/lift-launch-v2-transcript.txt) · [Four track cuts and proof](recordings/launch/README.md) · [Results dashboard](https://vasubansal7576.github.io/lift/).

**All experiment traffic is SIMULATED.** The videos show the real system; browser task probes stand in for users. No compliance or real customer-revenue claim is made. This one project enters all four [Toggle Wars tracks](docs/submission/CHECKLIST.md).

## How it fits together

```mermaid
flowchart TD
  URL[Existing website URL] --> L1["L1: scan, guarded repairs, before/after gate"]
  L1 --> Owner["Owner review: 0% start, Approve / Undo"]
  Owner --> Edge["Worker injects approved spec; source export for review"]
  L1 --> L2["L2: generate, gate, cross and mutate designs"]
  L2 --> F["Flagsmith: multivariate flags, SDK assignment, Experiments"]
  F --> Events["Served-page tasks → SDK events → warehouse results"]
  Events --> Approval["Fresh evidence + exact approval → winner rollout"]
  Approval --> F
  F --> Edge
  Local["Browser-local signals + visitor preferences"] --> L3["L3: six session need states"]
  L3 --> F
  F --> Responses["Calm view, reading aids, larger targets, form help"]
  Responses --> Undo["Visible Undo / Keep always"]
```

A failed evaluation leaves the original site in place. Runtime guards and a rendered-page accessibility check run before proposed variants receive traffic. Automated checks cover only the states and rules they can measure.

## Try it

Needs Node 20+, npm and Playwright Chromium. Self-hosting also needs Docker Compose (Docker Desktop or Colima).

```sh
npm ci
npx playwright install chromium
```

**Self-hosted, one command after installation:**

```sh
npm run selfhost:up
```

This starts pinned OSS Flagsmith at `http://127.0.0.1:8000`, then bootstraps a local account, project and Postgres evaluation warehouse. Credentials are generated into `~/.config/lift/lift.env` with mode 0600 and are never printed. [Full setup and reuse guide](selfhost/README.md).

```sh
npm run site -- --selfhost --port 4280
npm run selfhost:dashboard -- --port 4281
# Separate terminal: dry run first (exit 3 means waiting, not rollout)
npm run skill:a11y
```

Open `http://127.0.0.1:4280/checkout/`. To run the whole local CLI-backed experiment explicitly: `npm run skill:a11y -- --apply --start --flag my_a11y_demo`. It sends **SIMULATED** events, waits for real results, and requires `APPROVE <id>` at a TTY before rollout. The worker starter is `npm run selfhost:edge -- --config selfhost/edge.example.json`; it starts at control only. [Integration settings](selfhost/README.md#run-the-worker-integration).

**Flagsmith Cloud, free-tier path:**

1. Create your own Flagsmith account/project and Development environment. Enable its managed experiment warehouse and confirm it is connected.
2. In a private `~/.config/lift/lift.env` (0600), supply the organisation admin credential, public client environment key and private server-side evaluation key shown in [.env.example](.env.example). Preserve existing entries. Set the four endpoints below; keep credentials out of tracked files.

   ```sh
   FLAGSMITH_API_URL=https://edge.api.flagsmith.com/api/v1/
   FLAGSMITH_ADMIN_API_URL=https://api.flagsmith.com/api/v1/
   FLAGSMITH_EVENTS_URL=https://events.api.flagsmith.com/
   FLAGSMITH_DASHBOARD_URL=https://app.flagsmith.com
   ```

3. Load that private file into your terminal, then bootstrap and run one fixture experiment:

   ```sh
   set -a; . ~/.config/lift/lift.env; set +a
   npm run bootstrap
   npm run experiment
   npm run site -- --port 4280
   ```

The legacy fixture runner can complete its experiment from Flagsmith’s decision; the L2 and Agent Skill workflows add an explicit approval stop. Local evaluation and batched bot events reduce Cloud API use. Watch your free-tier quota. [Methodology and simulation assumptions](docs/methodology.md).

**Scan an unfamiliar URL:**

```sh
nice -n 15 npm run scan -- https://example.org/path --out artifacts/site
npm run lift -- report artifacts/site/result.json --port 4282 --rollout 10
```

Open the local owner report to inspect the evidence and Approve/Undo. A scan is a preview, not a public deployment. [Worker integration, source export, watchdog and model settings](docs/fixer.md). Model keys are optional; rule/local-model paths are labelled. Respect site access restrictions.

## Built and demonstrated

| Capability | Working proof | Details |
| --- | --- | --- |
| **L1 any-URL repair**: scan, task evidence, owner Approve/Undo, source export | [Owner flow](recordings/s2/owner-approve-undo.mp4), [real public page through Worker](recordings/s2/worker-real-site.mp4) | [Fixer](docs/fixer.md); residual findings stay visible |
| **L2 gated evolution**: drafts, rejected candidates, lineage, native Experiments, approval | [Draft review](recordings/s3/gemini-review.webm), [approval](recordings/s3/approve.mp4) | [Proof and completed winner](recordings/s3/README.md); hybrid model/template run |
| **L3 cognitive-overload balancer**: six needs, reversible supports, session-only evaluation | [Calm mode](recordings/s4/overload.mp4), [motor targets + Undo](recordings/s4/targets.mp4), [current consent](recordings/s4/banner.mp4) | [L3](docs/l3.md); replayed signals labelled SIMULATED |
| **Accessibility passport**: saved preferences on sites without Lift | [Measured off → on → off](recordings/s5/preferences-v2/passport-off-on-off.webm) | [Extension and limits](docs/s5-ambitious.md) |
| **Agent readiness and deploy guard** | [Task before/after](recordings/s5/agent-side-by-side.webm), [regression watcher](recordings/s5/deploy-guard.webm) | [Proof ledger](recordings/s5/README.md); bounded tasks, repairs staged at 0% |
| **Easy read, generated captions, talk to buy** | [Easy read/captions](recordings/s6/easy-read-captions.webm), [shopping agent](recordings/s6/talk-to-buy.webm) | [Reach](docs/reach.md); typed-agent proof, Hindi off |
| **Self-hosted Flagsmith integration**: reusable client, dashboard, Worker starter | [Cold start](recordings/t3-t4/t3-selfhost-up.mp4), [flag changes real page](recordings/t3-t4/t3-site-reads-selfhosted-flag.mp4) | [Self-host guide](selfhost/README.md) |
| **Packaged Agent Skill**: full official-CLI job with guarded rollout and cleanup | [Full source recording](recordings/t3-t4/t4-skill-run.mp4), [short T4 cut](recordings/launch/t4-review.mp4) | [Skill](skills/flagsmith-a11y-experiment/SKILL.md), [measured agent usage](skills/flagsmith-a11y-experiment/TOKENS.md) |

## What Flagsmith actually does

| Layer / workflow | Flagsmith use in current code | Boundary |
| --- | --- | --- |
| L1 owner/edge | Dedicated owned multivariate rollout flag, sticky identity evaluation, allocation read-back | Starts at 0%; gate before approval; Undo restores control. Scan alone does not create a conversion experiment. |
| L2 evolution | New multivariate flag + native Experiment per generation; SDK exposures/occurrence events; warehouse `n`, conversions, `chance_to_win`, confidence interval | Candidate gate precedes enrollment. Sample floors and fresh evidence precede approval. Complete + environment allocation verify rollout. No local math selects this champion. |
| L3 v2 | Six `lift_state_*` transient traits, six need segments and `lift_l3_*` response flags; `lift_l3_experiment` holds control/calm | Raw interaction signals stay local. The legacy `overstimulated`/`l3_sensory_safe` demo also remains. [Transient-state evidence](recordings/s4/PROOF.md). |
| Reach / passport | Reach delivery uses its rollout flag in the Worker; passport session sharing is opt-in through transient evaluation | Local preferences work without Flagsmith; no diagnosis or permanent behaviour profile is required. |
| Self-host integration | Actual OSS Admin API + browser SDK, Postgres evaluation warehouse, managed flags/results dashboard | Docker stack is local; Postgres setup is for evaluation. No public Worker deployment. |
| T4 Agent Skill | Official Flagsmith CLI native feature/variant/weight verbs; `flagsmith api` for experiment lifecycle and ID-based cleanup | Dry-run default, exact TTY approval, remote/prod guards; cleanup matches recorded ID/name. Repository scripts required. |
| Legacy fixture fleet | Bundled two-arm experiment per site; Node local evaluation, JS browser assignment, SDK metric events, warehouse inference and complete/default APIs | Assumed persona mix; pricing is a deliberately losing pipeline check. [Full methodology](docs/methodology.md). |

## Honest limits

- **Safe by default on unfamiliar sites; largest gains on pages full of basic errors.** An independent private 16-site check reported newly introduced violations **24 → 0** after generalisation fixes and gate failures **5 → 1**. Ordinary-site changes were modest (152→144, 53→49, 105→103 findings). Unjudgeable dynamic pages received no fixes. This is the orchestrator’s private evaluation, not a public benchmark dataset or a guarantee.
- **SIMULATED visitors are not customer evidence.** Legacy fixture wins depend on assumed persona mixes. L2’s proven G1 champion came from template fallback; G2/G3 were inconclusive. The separate ten-draft Gemini proof passed only one draft. [Exact provenance](recordings/s3/README.md).
- **No full compliance claim.** Semantic image descriptions, language meaning and real assistive-technology use still need review. Browser accessibility-tree probes are not a real screen reader or disabled-tester study. A paid-tester network is [a design](docs/tester-network.md), not a live service.
- Strict CSP, complex dynamic pages, ambiguous controls and missing early handler observation can prevent safe repair. Source export produces a patch for review; it does not automatically merge or publish it. Phone-authenticated L2 rollout is not implemented.
- Hindi is off after meaning errors. Generated English/captions are fallible; public-video word error rate is unknown. The talk-to-buy recording uses typed commands; physical microphone/audio behaviour was not verified. The Indian-site index stays local and unpublished.
- L3 tuning improved **89.96 → 93.59** on a held-out **SIMULATED** corpus from the same generator. It does not establish benefit for real people. [Tuning evidence](docs/evidence/hillclimb-l3.md).
- The T4 skill-file footprint fell **18.8%** in the orchestrator’s [PR #16 comparison](https://github.com/VasuBansal7576/lift/pull/16). This is distinct from provider-reported full coding-agent usage, which includes system/tool context and caching. [Measurement limits](skills/flagsmith-a11y-experiment/TOKENS.md).

## Verify and tune

```sh
nice -n 15 npm run typecheck
nice -n 15 npm run test:unit -- --maxWorkers=2
nice -n 15 npm run test:e2e -- --workers=1
```

Tunable JSON + evaluation commands: [L1](docs/fixer.md), [L2](docs/evolution.md), [L3](docs/evidence/hillclimb-l3.md). [Submission package](docs/submission/CHECKLIST.md) includes track criteria, proof links and captain-only steps. The full 1080p master is retained outside Git; [delivery manifest](recordings/launch/README.md) records its location and scan results.

## Credit and license

Lift follows [curbcut](https://github.com/VasuBansal7576/curbcut)’s barrier-first approach. [MIT](LICENSE) © 2026 Vasu Bansal.

Launch-film music: “Digital Lemonade” by Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/)), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. Film source and full licences: [video-v2/](video-v2/README.md).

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
### Per-need experiment guardrail (SIMULATED Panel)

[Guardrail CLI and dashboard](guardrail/README.md) scan existing Flagsmith multivariate flags for per-need task lockouts, report Bayesian sample sizes and intervals, and propose audited segment overrides or bounded Thompson allocation changes. Scans are read-only; every write needs a content-bound `APPROVE` phrase at a real TTY. Depends on the S12 Persona Panel runtime.

### Repairs in the page's language

Missing document language affected **13.5% of home pages** in the [WebAIM Million 2026](https://webaim.org/projects/million/)—one of its six most common error types. Lift now uses local GlotLID identification, with labelled CLD3/franc fallbacks, to propose missing or wrong language declarations and identify foreign-language blocks. Generated names and descriptions must match the element language; uncertain output remains unfixed. Coverage is finite, and short/mixed-language text can require owner review.

[Language repairs, meaning checks, native voices and evaluation](docs/languages.md) documents the model licences, installation, tunables and limitations. Run `npm run eval:languages -- --config fixer/languages/config.json --targets fixer/languages/targets.json`. The passport and browser L3 evaluations can send a coarse transient `lift_lang` trait; sharing the passport's preferences remains opt-in.

## Instant public-URL review (S11)

Run `npm run instant` and open the printed local URL. Scans stream automated findings separately from heuristic review suggestions, then show the full safety-gate verdict. On macOS, **Hear your page** plays synthetic speech from Chromium's real accessibility tree, with downloadable audio/transcripts and an amplitude waveform. It is not a real screen reader or compliance certification. `npm run instant -- --controls` connects the existing guarded Flagsmith Approve/Undo controls; a plain local preview configures no traffic.

CLI: `npm run lift -- scan https://example.com --hear --out artifacts/review` (`--record` adds audit footage). The optional structural template library defaults off (learning also off); enable it explicitly to evaluate reuse. The same gate still runs on every newly bound template. `fixer/config.json` contains timing/model/library tunables; `npm run --silent eval:s11 -- --config <file> --targets <file>` emits the JSON score. See [measured speed evidence](docs/evidence/s11-speed.md), [frozen library evaluation](docs/evidence/s11-fingerprints.md) and [native delivery proof](docs/evidence/s11-native.md).

`npm run lift -- native <result.json> --out artifacts/native` prepares and separately gates an HTMLRewriter bundle for supported declarative repairs, including JavaScript-disabled checks. `lift edge` uses a successful attached native bundle locally. Unsupported or changed input fails open; guard-dependent/dynamic CSS stays on the ordinary client route. Native warm-delivery timings are distinct from a new URL's scan and gate.
