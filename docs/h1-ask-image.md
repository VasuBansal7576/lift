# H1: "Ask this image" and the Alt+L quick panel (passport extension)

Part of the passport extension (`passport/`). Both features work on any site, with no
hostname-specific logic and no site-owner involvement.

> Image answers come from a small local AI model and are wrong about 1 time in 18 in our held-out tests so far
> (3 of 54 answers across describe, text and colour questions, on 18 new real images that were not used to choose the design;
> the full 30-image held-out set is not finished). The earlier "1 in 15" (6 of 90) was measured on the 30 images used to choose
> the design, so it was in-sample.
> Check anything important. Colour answers also show a pixel check measured from the image itself.

## Ask this image (Alt+I)

- Focus an image (or a link or button that wraps one), or hover over it, then press **Alt+I**.
- A dialog opens: a labelled question field, three quick questions (**Describe it**,
  **What text is in it?**, **What colour is it?**), an **Ask** button, and a live region.
- **Colour questions** ("What colour is it?", or any typed question with a colour word) use the model with the
  **plain** prompt, shown with the AI prefix. The extension also measures the colours from the image's pixels
  (`passport/colour-measure.ts`, no model) and always shows a second line: "Pixel check: mostly red, grey (whole image)."
  When the two clearly disagree (for example the model says black and white but the pixels carry real colour), the line
  "These disagree — treat with caution." is added. For a question about one object, the pixel check adds
  "This describes the whole image, not one object."
- Describe and text questions go to the local model with the honesty prompt:
  the question and the image's pixels go to the local model **qwen2.5vl:3b** at
  `http://127.0.0.1:4148` (Ollama). Nothing is sent to any other host.
- Every answer is shown and spoken with the prefix **"AI description, may be wrong:"**.
- The model is told to answer only what is clearly visible, to say "I can't tell." when unsure, to
  answer in one or two short sentences, and not to ask questions (`buildPrompt`, `HONEST_INSTRUCTION`).
- Generation is capped (`ANSWER_OPTIONS`: 80 tokens, low temperature, stop sequences at line breaks and
  at "Question", "Answer:", "Q:", "A:" and numbered items), so the model can't keep writing its own Q&A.
- The answer is passed through `sanitiseAnswer`, which keeps only the first answer (cut at a line break,
  numbered item or Q:/A: marker), keeps at most two sentences, and rejects:
  - answers with a question mark (the model asked something of its own): "invented-question";
  - structured junk such as number lists or brackets: "not-prose";
  - empty output: "empty-answer".
  A rejected answer is never shown; the user gets the plain error text instead.
- Errors are plain sentences, for example "The local vision model is not running on this
  computer (127.0.0.1:4148). Start Ollama with the qwen2.5vl:3b model, then try again."
- Cross-origin images: the page can't be read from canvas, so the extension fetches the image
  itself (no cookies, no referrer, 8 s timeout, image content types only, 6 MB cap enforced while
  streaming). Same-origin and data: images are drawn to a canvas and downscaled to 768 px.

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

## Accessibility of both dialogs

- Modal dialogs with `role="dialog"`, `aria-modal`, and a heading that names them.
- Focus trapped inside, Esc closes, focus returns to what had it before.
- Rendered in an open shadow root with constructable stylesheets, so site CSS can't restyle them
  and a strict page `style-src` CSP can't block them.
- Zero axe violations (WCAG 2.2 A/AA plus best practice), checked in unit and e2e tests.

## Shortcuts

Alt+I and Alt+L are declared as extension commands (changeable at `chrome://extensions/shortcuts`)
and also handled by a page keydown listener. Both paths are idempotent: a dialog that is already open
is not opened twice.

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
- Vision models still invent details. The eval in `proofs/h1/PROOF.md` grades 30 real images, three
  questions each, against three local models. Honest prompts reduce the number of invented answers but do
  not remove them, and the eval table lists the remaining failures.
- Ollama's `\n` stop sequence ends some plain-prompt answers after a preamble such as "Here's a description
  of the image:". Those are graded as empty. Honest-prompt answers are not affected in the eval.
- The first question after the model loads takes several seconds.
