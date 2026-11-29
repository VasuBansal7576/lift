# Ask image and quick support

Part of the passport extension (`passport/`). Both features use the page you are visiting, with no
hostname-specific logic or site-owner setup. The image and CSP limits below still apply.

> Image answers come from a small local AI model and are wrong about 1 time in 18 on 18 new images so far
> (3 of 54 answers across describe, text and colour questions; held-out, not used to choose the design).
> The full 30-image held-out set is not finished. The earlier "1 in 15" (6 of 90) was measured on the 30 images
> used to choose the design, so it was in-sample.
> Check anything important. Colour answers also show a pixel check measured from the image itself.

## Ask this image (Alt+I)

Focus or hover over an image, or a link/button wrapping one, then press **Alt+I**. The dialog has a labelled question field, **Describe it**, **What text is in it?**, **What colour is it?**, an **Ask** button and a live region. Every answer is shown and spoken with **“AI description, may be wrong:”**.

Describe and text questions send the question and image pixels to local **qwen2.5vl:3b** at `http://127.0.0.1:4148` through Ollama. Nothing is sent to another host. The honesty prompt (`buildPrompt`, `HONEST_INSTRUCTION`) asks for one or two short sentences about visible details, or “I can't tell.” when uncertain.

Colour questions use the plain model prompt. The extension also measures whole-image pixel colours without a model (`passport/colour-measure.ts`) and shows a second line, such as “Pixel check: mostly red, grey (whole image).” Clear disagreement adds “These disagree — treat with caution.” Questions about one object also get “This describes the whole image, not one object.”

`ANSWER_OPTIONS` caps generation at 80 tokens with low temperature and stop sequences at line breaks, “Question”, “Answer:”, “Q:”, “A:” and numbered items. `sanitiseAnswer` keeps the first answer, ending at a line break, numbered item or Q:/A: marker, and retains at most two sentences. It rejects question marks (`invented-question`), lists/brackets (`not-prose`) and empty output (`empty-answer`). A rejection shows a plain error instead of the answer.

If the model is unavailable, the dialog explains how to start Ollama with qwen2.5vl:3b and try again. The first question after loading takes several seconds.

For cross-origin images, the extension fetches without cookies or referrer, with an 8-second timeout, image-only content types and a streaming 6 MB cap. Same-origin and data images use canvas; images are downscaled to 768px.

### Local model setup

```
OLLAMA_HOST=127.0.0.1:4148 OLLAMA_MODELS=<store> OLLAMA_MAX_LOADED_MODELS=1 \
OLLAMA_ORIGINS='chrome-extension://*,http://127.0.0.1:*,http://localhost:*' ollama serve
```

`OLLAMA_ORIGINS` must allow `chrome-extension://*`. The extension's service worker sends an
`Origin: chrome-extension://…` header, and Ollama rejects it with HTTP 403 by default. This only
affects the loopback server.

## Alt+L quick panel: "What's hard right now?"

Five large buttons. Each one drives an existing L3/passport response, through the same
controller and state names (no duplicated response code):

| Button | Existing response |
|---|---|
| Read it to me | speaks the page summary (`extractSummary`, `speakText`) |
| Calmer | `overload` (pauses motion and media, hides distractions) |
| Bigger | `motor_difficulty` (bigger targets, click instead of hover) |
| Simpler | `reading_difficulty` (plain summary, line focus, glossary) |
| Help me fill this | `form_struggle` (guided form help) |

Changes are applied to the page and can be reverted with **Undo** in the page banner.

## Dialogs and shortcuts

Both dialogs use `role="dialog"`, `aria-modal` and a naming heading. They trap focus, close on Escape and return focus to its prior location. An open shadow root and constructable stylesheets isolate them from page CSS and strict `style-src` policies. Tested states have zero axe violations under WCAG 2.2 A/AA plus best practice.

Alt+I and Alt+L are extension commands you can change at `chrome://extensions/shortcuts`. A page keydown listener handles them too; both paths leave an already-open dialog alone.

## Tests

- `npm run test:unit:h1`: message validation, sender check, bounded fetch, error text, quick-action
  mapping, and axe plus focus behaviour of both dialogs in headless Chromium.
- `npm run test:e2e:h1`: one Playwright spec that loads the unpacked extension on a local fixture
  and uses the real local qwen2.5vl:3b model (start it first).
- `npm run h1:eval -- --model <name> --mode honest|plain --images <dir> --meta <json> --from N --count 6 --out <file>`:
  runs the extension's own prompt, options and sanitiser through a local model for a window of images and
  records every raw output, the cleaned answer and any rejection. `scripts/h1/rescore.ts` re-applies the
  current sanitiser to recorded raw outputs without calling a model.

## Limits

- Only `<img>` elements (and links or buttons wrapping them) are targeted, not SVG or CSS
  backgrounds. Canvas-only and video frames are not supported.
- Vision models still invent details. The recorded evaluation grades 30 real images, three
  questions each, against three local models. Honest prompts reduce the number of invented answers but do
  not remove them, and the remaining failures stay in the evaluation output.
- Ollama's `\n` stop sequence ends some plain-prompt answers after a preamble such as "Here's a description
  of the image:". Those are graded as empty. Honest-prompt answers are not affected in the eval.
- The first question after the model loads takes several seconds.
