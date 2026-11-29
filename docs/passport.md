# Accessibility passport

Save the support you want in an unpacked Chrome extension. The passport reuses the repair rules, declarative runtime, L3 responses and axe gate; repair decisions do not branch on hostnames or demo selectors.

## Install

```sh
npm ci
npm run passport:build
```

Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose `dist/passport/`. Open Accessibility Passport, choose needs, then Save. Existing HTTP(S) pages update without a reload. No build server is needed. The complete runtime, deterministic fixer and axe are bundled; no remote code, model, account or API key is used.

Needs are stored only in `chrome.storage.local`.

Passport scales each text element from its original computed size by 1.25 (including px and inline-important author styles), supplies WCAG 1.4.12 override spacing (1.5× line, 2× paragraph, 0.12em letter, 0.16em word), promotes inline links to minimum 44×44 targets, uses a 3px two-colour focus indicator, pauses CSS/Web Animations and autoplay, and supplies high/soft contrast, local plain-language reading aid, reading spacing/line focus/read-aloud, and stronger keyboard focus.

It never reads field values into scan evidence. All repair generation is in-page. The reading aid copies an excerpt and replaces a small vocabulary locally; it is **not AI summarisation, translation or a guarantee of easier comprehension**. Original text remains available.

Generated operations are tested incrementally in combination against the existing runtime guards. Whole-page axe WCAG A/AA gates compare node identities before/after repairs and before/after preferences. New failures undo the transaction. There is also an explicit Undo for this page. Saved changes, disable and reset take effect in existing pages; transactions are serialised and undone before reapplying.

Preferences may be skipped if their gate fails. A strict page script/style CSP is respected, even though Chromium permits some privileged extension operations; a fixed, packaged MAIN-world inline probe tests the page's actual policy. CSP rejection leaves the original page. Browser-internal pages, extension stores, closed shadow trees and cross-origin frames are outside this version's scope.

New SPA content is not continuously rescanned; refresh to recompute repairs.

Sharing is **off by default**. With explicit opt-in, Lift-enabled pages may receive the seven needs as transient Flagsmith traits through either:

- A same-origin proxy declared as `<meta name="lift-passport-proxy" content="/your-proxy">` (the owner supplies the proxy), or
- Existing L3 v2's `#lift-l3-config` JSON with `flagsmithApiUrl` and its **public client** `flagsmithEnvironmentKey`.

Only transient needs and a random, memory-only document identity are sent. Every trait and the root identity request has `transient: true`; no cookies or persistent SDK identity are used. This opt-in is an explicit exception to local-only storage, explained in the popup. A site owner can observe applied adaptations, as with any page-level accessibility changes.

There is no claim that extension needs are hidden from the visited page.

`npm run s5:proof -- passport` records fresh profiles on Books to Scrape, Python.org, W3C and GitHub (CSP rejection). `nice -n 15 npx tsx scripts/s5/session-proof.ts` proves a real self-hosted transient evaluation with no matching persistent identity and shows the local reading aid. No real-site form is submitted.

The revised proof, `nice -n 15 npx tsx scripts/s5/preferences-proof.ts`, records the same public pages off → on → off with a live, labelled measurement readout; `scripts/s5/capture-snapshots.ts` saves anonymous public DOM and author CSS for deterministic offline snapshot regression tests. Snapshots retain source URLs, capture times and SHA256 digests.

Tests also cover inline-important CSS, open shadow roots, real WAAPI/MediaStream pause and exact computed-style restoration.
