# S2 selected evidence

- `owner-approve-undo.mp4`: continuous local owner report, includes real recorded task probes and live Cloud Flagsmith Approve → 100%, Undo → control. About54seconds; task video plays first, approval around31seconds and Undo around50seconds. Browser is a fresh incognito profile.
- `worker-real-site.mp4`: continuous36.75seconds of the real W3C public demo through local `wrangler dev` on current main. Control33 missing alts → applied treatment23 with lang=en → Undo33 and original language. The video retains the Flagsmith propagation wait and real page reloads; the JSON read-back is in docs/evidence/s2/worker-state.json. Remaining23 descriptions stay unfixed.
- `auto-rollback.png`: local owner report status after the live watchdog restored treatment from10% to0% on an owned source regression. Independent API read-back is in `docs/evidence/s2/auto-rollback.json`.

Original clips, screenshots and full per-site scan artifacts are under `/Users/vasu/Desktop/lift-ops/proofs/s2/`. These clips are transcoded continuously at12fps to reduce repository size; no timeline cuts or fabricated page content. Assistive-tech announcements are explicitly labelled simulations using Chromium's accessibility tree. No real screen reader or disabled tester is claimed.
