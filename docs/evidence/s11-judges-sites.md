# S11 public-site demo runs

Public, read-only local audits on 29 November 2026. No forms, login, public deployment, approval or real-site flag write. These are detected axe **node/rule findings**, not unique WCAG rules or compliance scores. Tree and keyboard results are bounded simulations, not disabled-user testing.

The initial Flagsmith attempt was withheld because positional selectors drifted. The general fix prefers a unique safe tag/class selector before a positional path; it contains no hostname-specific repair logic. A subsequent run passed: 32 → 6 detected findings, 26 guarded operations, real tree probe failed → passed. The synthetic speech opening changed from `link; image` to `flagsmith api, link`. The new name came from a destination URL and is marked for owner review; it is not verified product meaning or a claim that every barrier is solved.

Flagsmith Docs initially passed with 16 → 16 findings and zero repairs. Both real-tree audio clips were identical: **no improvement claimed**. WeMakeDevs initially passed with 2 → 2 findings and zero repairs; these remaining issues should be reviewed respectfully. A zero-repair gate pass does not mean the page is fully accessible.

SQLite was explicitly declared as an additional public **training** page after read-only discovery. Its passed initial run had 27 → 25 findings and two names. Actual-tree audio changed `link; link` to `Try it live!, link; fiddle, link`. The first name uses adjacent visible text; the second uses the destination URL. Both remain reviewable generated labels. SQLite was not used as an unseen-site result.

Final continuous recordings use the original 1200ms settle, delayed-change observation, library off, and the corrected **request clock** including browser setup, gate, speech export and report creation. Their timelines record first-barriers streaming separately. The exact final outcomes, utterance diffs, timestamps and secret-scan results are in [the footage ledger](../../recordings/s11/README.md). Earlier recordings are preserved in the ops folder as historical UX evidence; their narrower audit clock must not be presented as the full request time.

Audio comes only from Chromium `Accessibility.getFullAXTree` roles/names in reading order, excerpted at the first proposed naming repair where possible. macOS Samantha reads at 300wpm; the report exposes waveform, transcript and WAV download. The browser videos are silent; separately exported WAVs must be aligned using machine-recorded playback timestamps. No hand-written narration is substituted.

Final server request times (gate, speech and report included): Flagsmith **25.111s**, SQLite **21.195s**, Docs **15.150s**, WeMakeDevs **43.369s**. The latter retains 2 → 2 findings and zero repairs; the rotating heading changed “Hackathons” to “GTM Events” between excerpts. That is untreated variation, not a Lift improvement. Each continuous video and exact diff preserves it.
