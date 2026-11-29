# S11 final request-clock footage

Continuous1920×1080,DPR2 Playwright videos, silent. Align the separate actual-tree WAVs at the timestamps below. Flow: URL → streamed findings → full gate/report → before audio → preview → after audio. No forms, login, public rollout or judge-site flag writes. Current1200ms settle/delayed-change guard; libraryoff. Samantha300wpm reads actual Chromium CDP Accessibility.getFullAXTree roles/names. This is synthetic speech, not VoiceOver or a disabled tester.

## docs.flagsmith.com

Recorded 2026-11-29T11:02:30.613Z. Gate **passed**; 16 → 16 axe node/rule findings; 0 approved operations. First findings **3.421s**; server request **15.150s**; UI submission→ready **15.348s**.

| Video second | Event                                      |
| -----------: | ------------------------------------------ |
|        0.110 | URL entry visible                          |
|        1.094 | Scan submitted                             |
|       16.442 | Full gate result and report ready          |
|       16.635 | Before audio playing                       |
|       34.963 | Before audio ended                         |
|       34.997 | Original and candidate screenshots visible |
|       37.166 | After audio playing                        |
|       55.348 | After audio ended                          |

`docs.flagsmith.com-instant.webm`, matching `*-before/after-listen.wav` and `.txt`, machine timelineJSON, entry/timing/hear/preview PNGs.

Exact timestamped transcript diff (only utterance separators split):

```diff
 No transcript change
```

**No repair improvement is claimed.** These are existing page structures, not fixes. Any transcript variation is untreated page/excerpt variation and cannot be attributed to a repair.

## www.flagsmith.com

Recorded 2026-11-29T11:00:33.473Z. Gate **passed**; 32 → 6 axe node/rule findings; 26 approved operations. First findings **5.675s**; server request **25.111s**; UI submission→ready **25.436s**.

| Video second | Event                                      |
| -----------: | ------------------------------------------ |
|        0.120 | URL entry visible                          |
|        1.086 | Scan submitted                             |
|       26.521 | Full gate result and report ready          |
|       26.762 | Before audio playing                       |
|       41.555 | Before audio ended                         |
|       41.587 | Original and candidate screenshots visible |
|       43.791 | After audio playing                        |
|       58.807 | After audio ended                          |

`www.flagsmith.com-instant.webm`, matching `*-before/after-listen.wav` and `.txt`, machine timelineJSON, entry/timing/hear/preview PNGs.

Exact timestamped transcript diff (only utterance separators split):

```diff
--- before @ 26.762s
+++ after @ 43.791s
@@ -1,5 +1,4 @@
-link
-image
+flagsmith api, link
 Sign In, link
 Contact Us, link
 Start Free, link
```

`flagsmith api` is URL-derived and marked for owner review, not verified product meaning.

## www.sqlite.org

Recorded 2026-11-29T11:01:32.159Z. Gate **passed**; 27 → 25 axe node/rule findings; 2 approved operations. First findings **6.991s**; server request **21.195s**; UI submission→ready **21.424s**.

| Video second | Event                                      |
| -----------: | ------------------------------------------ |
|        0.111 | URL entry visible                          |
|        1.118 | Scan submitted                             |
|       22.542 | Full gate result and report ready          |
|       22.833 | Before audio playing                       |
|       40.926 | Before audio ended                         |
|       40.958 | Original and candidate screenshots visible |
|       43.127 | After audio playing                        |
|       61.408 | After audio ended                          |

`www.sqlite.org-instant.webm`, matching `*-before/after-listen.wav` and `.txt`, machine timelineJSON, entry/timing/hear/preview PNGs.

Exact timestamped transcript diff (only utterance separators split):

```diff
--- before @ 22.833s
+++ after @ 43.127s
@@ -1,5 +1,5 @@
-link
-link
+Try it live!, link
+fiddle, link
 SQL Syntax, link
 Pragmas, link
 SQL functions, link
@@ -12,4 +12,4 @@
 Introduction, link
 List of C-language APIs, link
 The CLI (Command-Line Interface), link
-The TCL Interface Spec, link
+Commit History, link
```

SQLite is declared public training, not held out. `Try it live!` uses adjacent visible text; `fiddle` uses its destination URL. Both require review. The tail differs because each real-tree excerpt is independently bounded to about12–20seconds; do not count different tail content as repairs.

## www.wemakedevs.org

Recorded 2026-11-29T11:03:48.462Z. Gate **passed**; 2 → 2 axe node/rule findings; 0 approved operations. First findings **6.544s**; server request **43.369s**; UI submission→ready **43.530s**.

| Video second | Event                                      |
| -----------: | ------------------------------------------ |
|        0.114 | URL entry visible                          |
|        1.065 | Scan submitted                             |
|       44.595 | Full gate result and report ready          |
|       44.880 | Before audio playing                       |
|       61.744 | Before audio ended                         |
|       61.773 | Original and candidate screenshots visible |
|       64.042 | After audio playing                        |
|       80.956 | After audio ended                          |

`www.wemakedevs.org-instant.webm`, matching `*-before/after-listen.wav` and `.txt`, machine timelineJSON, entry/timing/hear/preview PNGs.

Exact timestamped transcript diff (only utterance separators split):

```diff
--- before @ 44.880s
+++ after @ 64.042s
@@ -5,7 +5,7 @@
 Sign in, button
 Partner with us, button
 BUILD COOL STUFF. SHIP REAL PROJECTS. JOIN THE COMMUNITY., StaticText
-World's Most Engaging Hackathons, heading
+World's Most Engaging GTM Events, heading
 Events, button
 For companies, button
 200K+, StaticText
```

**No repair improvement is claimed.** These are existing page structures, not fixes. Any transcript variation is untreated page/excerpt variation and cannot be attributed to a repair.

## Native proof

`native-real-selfhost-js-disabled.webm` is an owned **LOCAL SYNTHETIC SAMPLE**, using actualworkerd HTMLRewriter and real self-hosted Flagsmith. No clientruntime. At the first navigation, the JSdisabled textbox/button are unnamed; about2s into the clip, the native variant names them Email address / Continue to details. Exact names, before/after screenshots and raw measurement are in the native files. Undo0was independently verified.367x is cold authoring versus warm already-gated delivery, not a new-site gate.

## Measurement and media scope

Video times start at the recorder; server request includes browser setup, gate, artifacts, speech and report construction. UI additionally includes response/rendering. These are individual examples, not batch medians. Earlier first-pass recordings remain in the ops parent folder and must retain their audit-clock caveat. Screenshots, transcripts and sampled video frames (~2fps plus scene changes) are secret/OCR scanned with one process; scanJSON results are attached after completion. No raw publicHTML or complete publicAX tree is committed.

## Secret-scan outcome

All five clips passed: **516 sampled frames**, plus standalone screenshots/transcripts, with zero key/email hits. Sampling is about2fps plus scene changes, one OCR process, not every encoded frame. [Combined scan metadata](media-secret-scan.json) lists each clip and count. The native controlled-page transcript TXT files were included. No masked or substituted utterances.

Final validation: **266 tests across20files passed**, plus typecheck. [Test log](tests.log.txt), [typecheck log](typecheck.log.txt). Native Worker checks execute actualworkerd; browser checks include JavaScript disabled and conservative delayed-change withholding.
