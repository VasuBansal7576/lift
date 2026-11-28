# Repair safety and repeatable evaluation

`npm run eval:fixer -- --config fixer/config.json --targets targets.txt --out artifacts/fixer-eval`

The target file contains one public HTTP(S) URL per line. Evaluation is serial and read-only:
POST/PUT and other write requests are blocked, including requests from page scripts.
This changes some applications; those limits are recorded in each result. No traffic is
sent to candidates by this command. `gate.passed` remains mandatory for edge preparation
and owner approval, and the live recheck repeats the control protocol.

## Controls

Each capture context requests reduced motion, disables CSS animations/transitions,
pauses Web Animations and autoplay media, and blocks service workers. Untreated pages
are captured on at least two loads plus the final load immediately before applying the
combined spec. Axe is repeated until two consecutive results match, within the attempt
budget. Baseline differences trigger another untreated load. Pages that keep varying
are **unstable, not judged**, have no regression penalty, and cannot receive approval.

The screenshot mask is derived exclusively from untreated captures. Changed pixels are
dilated by two pixels to cover moving edges. Candidate differences are measured only
outside that mask. If too much of the page must be masked, the result is not judged.
This preserves the configured visual threshold rather than increasing it for busy sites.
Script-driven carousels that ignore reduced motion may still require a repeat scan;
Lift does not disable application timers wholesale.

New axe findings on elements inserted after the last untreated snapshot are ambiguous
on live pages (for example an advertisement iframe). Those candidates are withheld as
unstable, never treated as a passed regression check. Findings on existing nodes still
block the candidate. Exact node/rule keys are used; improvements elsewhere cannot offset
a newly failing node.

## Repairs

- The operation vocabulary and parser are owned by `runtime/patch-rules.js`. The TS
  wrapper re-exports that list; unknown ops such as `contrast` are rejected. Contrast
  changes use the existing typed `injectCSS` op.
- Non-native keyboard controls require a computed name and an observed activation
  handler. Cursor styling or a role attribute alone is insufficient. The writer emits
  atomic promotion, with a configurable page cap; the runtime rechecks each node and
  enforces a transaction/page cap. Axe runs again after keyboard candidates.
- Paint changes compare actual computed foreground/background ratios before and after,
  including text descendants that inherit colours. Lower ratios, insufficient contrast,
  gradients, background images, transparency and unknown paint are rejected atomically.
- Missing labels use author text, placeholders, icon semantics or destination evidence,
  with sources and review requirements recorded. Missing image descriptions retain the
  existing model/OCR/labelled-rule pipeline. Exact duplicate image alt and visible text
  inside the same link may use `alt=""`; an image-only link cannot lose its name.
- A unique unlandmarked div with the page's only H1, a majority of body text and no
  navigation/banner/sidebar/footer is eligible for `role="main"`. The runtime verifies
  those conditions again. Ambiguous layouts require source repair.
- `aria-hidden="false"` is permitted only for a visible native control that is in the
  tab order, enabled, outside hidden/inert ancestors, with no hidden ancestor to reveal.
- Duplicate IDs are left for source repair. A read-only DOM snapshot cannot prove that
  an ID has no external stylesheet, script, fragment or IDREF consumers.

These are bounded automated checks, not certification or proof of screen-reader usability.
Functional image names and model descriptions still need semantic review. The keyboard
probe uses Tab without activating controls or submitting forms.

## Tunables

All tunables live in `fixer/config.json`; partial JSON overrides are merged by `loadConfig`.

| Setting | Purpose |
| --- | --- |
| `baselineSamples` (2–4) | Untreated loads before candidate probes; one final untreated load is added |
| `stabilityAttempts` (2–5) | Axe attempts per load, requiring consecutive equal results |
| `keyboardRepairLimit` (0–10; default 5) | Maximum atomic keyboard promotions proposed per page |
| `vision.maxImages` (0–32; default 8) | Local vision image budget per page |
| `gemini.enabled`, `gemini.model`, `gemini.maxCalls` | Explicit free-model selection and call budget |
| `vision.local.*` | Shared moondream endpoint, timeout, threads and load ceiling |
| `maxElements`, `maxPatches` | DOM discovery and operation budgets |
| `maxVisualChange`, `visualDiffThreshold` | Visible candidate change and pixel sensitivity |
| `settleMs`, `navigationTimeoutMs`, `requestIntervalMs` | Settle, navigation and origin pacing |

Run heavy jobs with `nice -n 15`, check machine load first, use one Playwright worker and
at most two Vitest workers. Keep local vision requests serial. Use a separate cache:
`LIFT_S2_LLM_CACHE=/path/to/lift-ops/llm-cache/s7` (legacy variable name retained).

## Crawl policy

RFC 9309 §2.3.1.3 allows crawling when robots.txt is unavailable with a 4xx status.
Lift treats 429 as temporary overload and defers, as it does for 5xx and unreachable
robots.txt. Explicit Disallow rules continue to apply. A non-HTML page response gets
one read-only retry using a browser User-Agent that still identifies LiftAccessibilityAudit.

Reference: https://www.rfc-editor.org/rfc/rfc9309.html#section-2.3.1.3
