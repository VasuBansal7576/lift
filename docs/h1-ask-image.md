# H1: "Ask this image" and the Alt+L quick panel (passport extension)

Part of the passport extension (`passport/`). Both features work on any site, with no
hostname-specific logic and no site-owner involvement.

## Ask this image (Alt+I)

- Focus an image (or a link or button that wraps one), or hover over it, then press **Alt+I**.
- A dialog opens: a labelled question field, three quick questions (**Describe it**,
  **What text is in it?**, **What colour is it?**), an **Ask** button, and a live region.
- The question and the image's pixels go to the local model **moondream** at
  `http://127.0.0.1:4148` (Ollama). Nothing is sent to any other host.
- Every answer is shown and spoken with the prefix **"AI description, may be wrong:"**.
- Errors are plain sentences, for example "The local vision model is not running on this
  computer (127.0.0.1:4148). Start Ollama with the moondream model, then try again."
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
  and uses the real local moondream model (start it first).
- `npm run h1:eval`: runs the extension's own prompts through moondream for a folder of images
  and writes every answer to JSON, including bad ones.

## Limits

- Only `<img>` elements (and links or buttons wrapping them) are targeted, not SVG or CSS
  backgrounds. Canvas-only and video frames are not supported.
- moondream answers vary widely. Some phrasings return an empty answer (reported as an error), and
  some answers are wrong. See `proofs/h1/PROOF.md` for a graded sample of 10 real images.
- The first question after the model loads takes several seconds.
