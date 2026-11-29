# Lift

Lift repairs barriers on existing websites and uses Flagsmith to test and deliver the changes, with owner approval and visitor Undo.

An unnamed button can stop someone using a screen reader. A hover-only menu can keep someone using a keyboard from reaching checkout. Lift gives site owners a way to inspect a repair, test it, and move an approved fix into their source.

A redesign can win an A/B test overall and still block someone using a keyboard. Before rollout, [Lift's guardrail](guardrail/README.md) checks each variant with simulated assistive-technology users. If a need is blocked and another version completes the task, it proposes a Flagsmith segment override for that group. You review the proposal and type `APPROVE` before it is applied. [See the recorded rehearsal](docs/evidence/README.md#experiment-guardrails).

[Try the live demo](https://vasubansal7576.github.io/lift/demo/) in about 30 seconds: open Judge mode, consent, then compare Lift off and on. [watch the 2:49 narrated film](https://youtu.be/bmwSKElfaaY) ([review copy](recordings/launch/lift-launch-v3-review.mp4), [captions](recordings/launch/lift-launch-v3.vtt), [transcript](recordings/launch/lift-launch-v3-transcript.txt); [music-only cut](recordings/launch/lift-launch-v2-review.mp4)), or run it locally with Node 22+:

```sh
npm run demo
```

Open `http://127.0.0.1:4440/demo/`. No keys are required; without credentials, the demo labels its provider LOCAL / OFFLINE. [Setup and details](docs/setup.md).

**Experiment traffic is SIMULATED. No compliance claim.** Browser task probes stand in for people; these results do not establish customer conversion gains or disabled-user benefit.

## What you can try

- [Hear your page](docs/demo.md#review-a-public-url): compare before/after audio synthesized from the real accessibility tree.
- [Five simulated customers](panel/README.md): inspect Persona Panel task attempts and unknown outcomes.
- [The guardrail](guardrail/README.md): check each variant by need and review a proposed fallback.
- [Ask this image and Alt+L](docs/ask-image.md): ask about an image or choose support in the passport extension.
- [Accessibility statement generator](docs/fixer.md#accessibility-statement-drafts): create an owner-editable draft from a scan.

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

Flagsmith assigns variants, targets support needs, collects SDK events and reports experiment results. Lift checks candidates before traffic and asks for approval before guarded rollout. Evaluation failures leave the original page in place. Visitors can undo session supports.

One project enters all four Toggle Wars tracks:

| Track | What you can inspect |
| --- | --- |
| [T1 · Test Something Real](docs/submission/T1.md) | A completed native Flagsmith experiment, with SIMULATED task events and verified rollout. |
| [T2 · AI Agents + Feature Flags](docs/submission/T2.md) | Repair proposals, gated evolution and explicit approval. |
| [T3 · Build on Open Source Flagsmith](docs/submission/T3.md) | A local self-hosted client, results dashboard and Worker integration. |
| [T4 · Flagsmith Agent Skills](docs/submission/T4.md) | A CLI workflow from gate to results, approval and cleanup. |

## What to expect

Repairs are conservative on unfamiliar sites. Dynamic pages, strict CSP and ambiguous controls can prevent them. Image descriptions and generated wording need review. The recorded evolution champion used a labelled template fallback; later generations were inconclusive. Hindi remains off after meaning errors. Screen-reader proxies, typed voice-agent commands and synthetic personas do not replace testing with disabled people.

Read the [guides](docs/README.md), [evidence and corrections](docs/evidence/README.md), or [submission checklist](docs/submission/CHECKLIST.md) for the exact scope of each result.

Lift follows [curbcut](https://github.com/VasuBansal7576/curbcut)'s barrier-first approach. [MIT](LICENSE) © 2026 Vasu Bansal. The film uses “Digital Lemonade” by Kevin MacLeod, edited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see the [full credits](video-v2/CREDITS.md).
