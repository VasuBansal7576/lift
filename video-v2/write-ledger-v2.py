"""Publish v2 proof after verify-v2.py. Does not write any v1 deliverable."""
from pathlib import Path
import json,hashlib
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');R=P.parent/'recordings/launch'
def j(f):return json.loads(f.read_text())
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def stamp(t):return f'{int(t//60)}:{t%60:04.1f}' if t%1 else f'{int(t//60)}:{int(t%60):02d}'
v=j(O/'validation-v2.json');plan=j(P/'timeline.json')
refs={k:s.replace('video/','video-v2/') for k,s in j(P.parent/'video/evidence/film-ledger.json')['sourceByScene'].items()}
refs.update({
 'persona':'video-v2/evidence/persona-summary.json; owner-gemma-final/summary.json, owner-report.png and five panel-before webms. Exact native headline:5 tried;0 could not;1 not yet measurable. SIMULATED; actual task=open cart→reach checkout. Four complete, low-vision search-budget unknown. No purchase or real-user research.',
 'guard-hook':'Risk framing for aggregate-only optimization, followed by a separate SIMULATED rehearsal; not a universal factual claim about every A/B experiment.',
 'guard-score':'recordings/s13/final-scorecard.png:1s native context, then magnified native banner and four relevant rows/columns. Screen reader and keyboard:B0/1 versus A1/1; B95%CI1.4–83.8%, A15.6–98.8%. All say Not enough data. Red editorial B-row outlines. Safety fallback, no statistical winner.',
 'guard-approval':'recordings/s13/guardrail-flow.mp4:11.25–13.25s wrong-id/no writes;17.9–20s exact APPROVE4f1020ebb09aefb26117; final hold0.9s. Historical workflow used earlier scorecard, disclosed. Recording harness stands in for owner.',
 'guard-native':'recordings/s13/final-native-override.png: native Segment Overrides, keyboard segment70, Control A100%, B0%; original experiment retained. Actual readback/native-evaluation.json. No reconstructed UI.',
 'guard-route':'recordings/s13/native-routing.mp4:12.2–15.6s, identity simulated-1; no-need→B, keyboard→A, actual Tab/Enter→Order confirmed. Fresh local SDK document, no forced query. B hold1s, final2.6s. Pointer-only B is deliberate SIMULATED fixture. No purchase.',
 'end':'Five-second CTA: Try it live→vasubansal7576.github.io/lift/demo; Built on Flagsmith; CC BY music credit.'})
def table(clips):
 rows=['| Film time | Scene | Source / scope |','| --- | --- | --- |']
 for c in clips:rows.append(f'| {stamp(c["start"])}–{stamp(c["start"]+c["duration"])} | {c["id"]} | {refs.get(c["id"],c["description"])} |')
 return rows
text='''# Lift launch v2 — evidence and review ledger

Recommended master: `/Users/vasu/Desktop/lift-ops/launch/lift-launch-v2.mp4`, **179.000s**. T1 v2:61.5s; T2 v2:65s. T3/T4 retain verified v1 cuts. V1 source, masters, captions and review files remain unchanged; preservation hashes pass. Nothing deployed, uploaded or submitted.

## Proposed YouTube titles

1. **Lift: A/B tests that cannot average away a need (Flagsmith)**
2. **Lift: From unnamed checkout fields to a tested preview**
3. **Lift Guardrail: Keep the experiment, protect the customer**

## Two full v2 review passes

Pass1: `checkpoints/v2-pass1.mp4`. All nine 1 fps sheets, six scene-neighbour sheets and both 150-frame statistic sheets inspected. The parent accepted the 24 s Guardrail, with one finding: breach rows were too small. The fix keeps 1 s native context, then magnifies exact native banner/column pixels with red B-row outlines. Wide intervals and Not enough data remain. No UI outcome text was replaced.

Final pass: `lift-launch-v2.mp4`. All nine 1 fps sheets, six scene-neighbour sheets(120 samples), both 150-frame statistic sheets and all twelve T1/T2 contact/edit sheets inspected. Critical UI also inspected at full resolution. Corrected detail: `checkpoints/v2-scorecard-fixed-5s.mp4`. No remaining picture findings. Human listening approval is not claimed.

| Criterion | Pass1 | Final pass |
| --- | --- | --- |
| Hook within 5 s | yes | yes: actual checkout focus, exact role wall |
| Problem by 30 s | editorial yes | yes; no audience study claimed |
| Flagsmith is the engine | yes | yes: assignment, events, rollout, remote Undo, native per-need override |
| One focal point | yes | yes: UI detail and response-led pushes |
| No dense/unreadable frame | fix | yes: native scorecard columns enlarged |
| Readable holds | except scorecard | yes: authored citations 50 px, native detail enlarged, qualifiers persist |
| No raw slideshow | yes | yes: focus, type, gate collision, cards, wipes, actual responses |
| Intentional beat motion | yes | yes: 120 BPM grid, expo reveals/pushes |
| Music arc | constructed | sparse problem, lift, drive, outro; ear review pending |
| Loudness/no clipping | measured pass | three mixes meet −14±0.5LUFS and≤−1dBTP |
| No dead air | signal pass | continuous bed except deliberate opening breath |
| Every number sourced | yes | claims.json and scene ledger below |
| SIMULATED visible | yes | Panel, separate rehearsal, live shop and experiment tags |
| No detected secrets/PII | source scans | six final encode scans, 2 fps+edits, strings, exact private values |
| Captions accurate | source timings |speech content matches Whisper; 3 VTT timing checks |
| Flash screen | pass | engineering screen ≤ 3 large transitions/s, not clinical certification |

## Claim boundaries

The hook is framed as the **risk of optimizing only the average**. The calibrated Guardrail has one independent screen-reader attempt and one keyboard attempt per variant, with wide posterior intervals. No statistical winner. Typed approval is an earlier workflow, labelled on screen. Final native override and same-identity SDK readback prove routing separately. Both variants pass axe; B deliberately uses a pointer-only button, so task probes reveal what the static gate misses. This is a separate self-hosted SIMULATED rehearsal, not the Cloud 800-identity experiment.

Exact Panel report: “5 of your customers tried to buy;0 could not;1 not yet measurable.” Actual task: **open cart and reach checkout**, not purchase. Four complete; low vision exhausts search budget and stays unknown. Simulated constrained agents, not disabled-user research. No staged shop failure.

S11 selected UI timing:22.204855166s, recorder1.065312792→23.270167958, archived `video-v2/evidence/s11/README.md` **line44** and its timeline JSON. On screen: “22.2s · this run ·19–26s typical across8sites(median–p90)”, plus training set,6/8passed and successful-preview percentiles. Batch median19.00s/p9026.06s covers6successes among8attempted training URLs, excluding audio export; selected UI run includes audio. No comparative speed claim. A later25.436s capture is distinct and is not paired with this ticker.

Cloud:800SIMULATED identities, >99%model belief, wide relative-lift interval+42.4%→+102.2%; no real conversion claim. “24→0” means newly introduced violations on16private unseen sites, not all errors. L3 score89.96→93.59 uses held-out SIMULATED traces from the same generator. S8 measured40.5min;425min manual baseline and384.5min saving are estimates.

## Encoded delivery measurements

| File | Duration | MiB | OCR samples | SHA256 |
| --- | --- | --- | --- | --- |
'''
lines=[text.rstrip()]
for f in v['files']:lines.append(f'| {f["file"]} | {f["duration"]:g}s | {f["bytes"]/1048576:.2f} | {f["ocrSampledFrames"]} | `{f["sha256"]}` |')
lines+=['','| Mix | LUFS integrated | True peak dBTP |','| --- | --- | --- |']
for a in v['loudness']:lines.append(f'| {Path(a["file"]).stem} | {a["integratedLUFS"]:.2f} | {a["truePeakDBTP"]:.2f} |')
lines+=['',f'Total final sampled OCR frames: **{sum(f["ocrSampledFrames"] for f in v["files"])}**. H.264 High,yuv420p,1920×1080,30fps,AAC,faststart. Size limits pass. One OCR process at a time; SHA256 binds scans to actual encodes. Seventeen exact configured private values checked without logging them. Raw-string exceptions, if present, are only individually reviewed exact hashes of six-byte compressed-media coincidences; no OCR or exact-private exceptions.', '', f'Engineering flash screen: maximum **{v["flashEngineeringMaxLargeTransitionsPerSecond"]}** large transition/s. Ten authored palette pairs, minimum5.836:1; captured UI is outside that assessment. Both150-frame WebAIM checks pass: values reveal once and hold. Whisper emits17tokens; the sole normalization is checkbox→check box, yielding18ordered words. Three source/layout gates have zero errors; dense-timeline, intentional overlap/reveal and independent-media warnings reviewed. Receipts: validation-v2.json; evidence/source-gates.json, final-visual-review.json, asr-diegetic.json and caption-validation.json.', '', '## Master sources','']+table(plan)
for n in ['t1','t2']:lines+=['',f'## {n.upper()} v2','']+table(j(P/'edits'/f'{n}.json')['clips'])
lines+=['','## Rebuild, licences and limits','','Editable source: video-v2/README.md. Exact crops, excerpts and holds:prepare-v2.py and evidence/v2-crops.json. Pinned HyperFrames0.9.106, local only. Heavy jobs take one slot, wait load≤8, nice15, one browser worker and four encoder threads. Final preset medium. Render timing:evidence/render-timing.json.','','Mix A has no narrator. Alex300wpm synthesizes exact real-tree strings as intentional diegetic speech; it is not a VoiceOver/tester recording. Music ducks9dB. Three local Kokoro82M auditions(af_heart,am_michael,bf_emma) remain in launch/voice-auditions/. No human narrator quality or listening approval claimed; Mix B withheld. Optional teaser omitted. V2 replaces the caption-probe scene, repeated generations, six-icon overview, four-track card and roadmap montage to stay179s. Future paid disabled-tester validation remains on the honesty card.','','Music:“Digital Lemonade” — Kevin MacLeod, [incompetech.com](https://incompetech.com/music/royalty-free/), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. End card retains credit. Original synthesized SFX:MIT; Space Grotesk:OFL. Full notices:CREDITS.md.','','The captain owns listening approval, any upload and submission. No accounts, credits, new models or deployments. V2 introduces film/docs changes only.']
proof='\n'.join(lines)+'\n'
for f in [P/'PROOF.md',O/'PROOF-v2.md',R/'PROOF-v2.md']:f.write_text(proof)
intro='''# Lift launch films

**[Watch launch v2 (2:59)](lift-launch-v2-review.mp4)** · [Captions](lift-launch-v2.vtt) · [Audio-described transcript](lift-launch-v2-transcript.txt) · [Proof and review ledger](PROOF-v2.md) · [Validation](validation-v2.json).

V2 adds the Persona Panel and24s Guardrail: per-need scorecard, exact approval refusal, Flagsmith override and same visitor→Order confirmed. Panel and Guardrail are SIMULATED; exact task, wide intervals, unknowns and historical workflow scope remain disclosed.

| Track | Cut | Captions | Audio-described transcript |
| --- | --- | --- | --- |
| T1 experiment + Guardrail,61.5s | [Watch](t1-v2-review.mp4) | [VTT](t1-v2.vtt) | [Text](t1-v2-transcript.txt) |
| T2 agent + approval,65s | [Watch](t2-v2-review.mp4) | [VTT](t2-v2.vtt) | [Text](t2-v2-transcript.txt) |
| T3 self-hosted,53.5s (v1) | [Watch](t3-review.mp4) | [VTT](t3.vtt) | [Text](t3-transcript.txt) |
| T4 Agent Skill,51s (v1) | [Watch](t4-review.mp4) | [VTT](t4.vtt) | [Text](t4-transcript.txt) |

V1 fallback: [film](lift-launch-A-review.mp4), [captions](lift-launch-A.vtt), [transcript](lift-launch-A-transcript.txt), [validation](validation.json), [original source/proof](../../video/PROOF.md). Full1080p masters stay in the captain’s local lift-ops/launch folder. Each review copy is under25MiB. Nothing uploaded or submitted.

Editable v2: [rebuild](../../video-v2/README.md), [claims](../../video-v2/evidence/claims.json), [crop receipts](../../video-v2/evidence/v2-crops.json), [credits](../../video-v2/CREDITS.md). Music:“Digital Lemonade” — Kevin MacLeod, [incompetech.com](https://incompetech.com/music/royalty-free/), [CC BY4.0](https://creativecommons.org/licenses/by/4.0/), edited. Mix A only; exact-tree speech, no narrator.

## Master scene ledger
'''
(R/'README.md').write_text(intro+'\n'+'\n'.join(table(plan))+'\n')
(P/'evidence/film-ledger.json').write_text(json.dumps({'timeline':plan,'sourceByScene':refs},indent=2)+'\n')
visual=[]
for n,folder,file in [('A','v2-final-review','lift-launch-v2.mp4'),('t1','v2-t1-review','t1-v2.mp4'),('t2','v2-t2-review','t2-v2.mp4')]:
 d=O/'checkpoints'/folder
 visual.append({'name':n,'videoSHA256':sha(O/file),'allListedSheetsInspected':True,'sheetHashes':[{'file':f.name,'sha256':sha(f)} for f in sorted(d.glob('*.jpg'))],'scope':'All1fps and scene-neighbour sheets inspected; A includes both 150-frame statistic sheets. Listening approval not claimed.'})
d=O/'checkpoints/v2-pass1-review'
visual.insert(0,{'name':'v2-pass1','videoSHA256':sha(O/'checkpoints/v2-pass1.mp4'),'allListedSheetsInspected':True,'finding':'Scorecard too small; corrected in final pass','sheetHashes':[{'file':f.name,'sha256':sha(f)} for f in sorted(d.glob('*.jpg'))]})
(P/'evidence/final-visual-review.json').write_text(json.dumps(visual,indent=2)+'\n')
(P/'V2-EDIT.md').write_text('# V2 completed edit\n\nSeven-second Persona Panel and24-second Guardrail integrated into the179-second master and T1/T2 cuts. See [PROOF.md](PROOF.md), [timeline.json](timeline.json) and [v2-slots.json](v2-slots.json). No placeholder or invented measurement remains. V1 source stays unchanged under video/.\n')
print('Wrote v2 proof, scene ledger and visual review receipts')
