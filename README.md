# Lift

An unnamed button can stop someone using a screen reader. A hover-only menu can keep someone using a keyboard from reaching checkout. [WebAIM's 2026 study](https://webaim.org/projects/million/) found detectable accessibility errors on 95.9% of the top million homepages.

Lift repairs these barriers on existing websites without changing their source. Flagsmith assigns the fixes, measures task events and controls rollout. Owners review changes and can undo them.

A redesign can win on average and still block a keyboard user. [Lift's guardrail](docs/guardrail.md) tests each variant with simulated assistive-technology users and proposes a working fallback for a blocked need. A Flagsmith segment override applies only after you review it and type `APPROVE`. [See the rehearsal](docs/evidence/README.md#experiment-guardrails).

[Try the live demo](https://vasubansal7576.github.io/lift/demo/) · [Watch the narrated film, 2:49](https://youtu.be/bmwSKElfaaY) · [Review copy](recordings/launch/lift-launch-v3-review.mp4) · [Music-only cut](recordings/launch/lift-launch-v2-review.mp4)

With Node 22+, run `npm run demo` and open `http://127.0.0.1:4440/demo/`. No keys are required; the provider is labelled LOCAL / OFFLINE without credentials. [Setup and details](docs/setup.md).

**Experiments run on SIMULATED visitors through Flagsmith's real assignment, event and results pipeline.** Real customer gains and disabled-user benefit remain unmeasured. No compliance claim.

## What you can try

- [Hear your page: before/after accessibility-tree audio](docs/how-it-works.md#hear-your-page).
- [Five simulated customers: Persona Panel](docs/panel.md).
- [Per-need experiment guardrails](docs/guardrail.md).
- [Ask this image and Alt+L in the passport extension](docs/how-it-works.md#ask-image-and-quick-support).
- [An accessibility statement from your scan](docs/how-it-works.md#accessibility-statements).

## How it works

```mermaid
flowchart LR
  Page[Existing page] --> Scan[Scan and draft repairs]
  Scan --> Gate[Runtime, axe and task gates]
  Gate --> Review[Owner review]
  Review --> Guardrail[Guardrail and Persona Panel]
  Guardrail --> Flags[Flagsmith assignment and experiments]
  Flags --> Delivery[Worker and browser runtime]
  Delivery --> Events[Observed task events]
  Events --> Review
  Review --> Source[Source patch for review]
```

| Toggle Wars track | What you can inspect |
| --- | --- |
| [T1 · Test Something Real](docs/submission/T1.md) | A completed native experiment and verified rollout. |
| [T2 · AI Agents + Feature Flags](docs/submission/T2.md) | Repair proposals, gated evolution and explicit approval. |
| [T3 · Open Source Flagsmith](docs/submission/T3.md) | A self-hosted client, dashboard and Worker integration. |
| [T4 · Agent Skills](docs/submission/T4.md) | A CLI job from gate to results, approval and cleanup. |

Dynamic pages, strict CSP and ambiguous controls can prevent repairs. Generated descriptions and wording need review; Hindi remains off after meaning errors. Browser proxies do not replace testing with disabled people. Read the [guides](docs/README.md) and [evidence](docs/evidence/README.md) for each feature's limits.

Lift follows [curbcut](https://github.com/VasuBansal7576/curbcut)'s barrier-first approach. [MIT](LICENSE) © 2026 Vasu Bansal. Film music: “Digital Lemonade” by Kevin MacLeod, edited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Film, captions, rebuild and credits](video/README.md).
