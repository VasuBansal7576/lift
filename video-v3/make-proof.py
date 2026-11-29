"""Package observed QA, claim boundaries and an audio-described transcript."""
from pathlib import Path
import json,hashlib,shutil,sys
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');V=O/'v3';R=P.parent/'recordings/launch';plan=json.loads((P/'timeline.json').read_text());src=json.loads((P/'evidence/source-validation.json').read_text());aud=json.loads((P/'evidence/voice-auditions.json').read_text());old={c['id']:c for c in json.loads((P/'evidence/v2-source.json').read_text())['timeline']}
trans=['Lift launch v3 — narration and audio description','', 'The opening uses intentionally robotic speech from the real checkout accessibility tree. Narrator: Kokoro af_heart, selected by local UTMOS22 strong plus Whisper WER. Music: Digital Lemonade by Kevin MacLeod, CC BY4.0, edited. This is recorded evidence, not a live service guarantee.','']
for c in plan:
 t=c['start'];trans.append(f'{int(t//60):02}:{t%60:06.3f} — {c["id"]}')
 trans.append('Picture: '+('Editorial risk framing: An average can hide exclusion. Check each need. Separate SIMULATED self-hosted rehearsal.' if c['id']=='guard-hook' else old[c['id']]['description']));
 if c['caption']:trans.append('On-screen explanation: '+c['caption'])
 if c['text']:trans.append('Narrator: '+c['text'])
 elif c['id']=='hook':trans.append('Screen-reader speech: textbox. textbox. textbox. textbox. checkbox.')
 elif c['id']=='repair':trans.append('Screen-reader speech: link; link. Then: Try it live!, link; fiddle, link.')
 trans.append('')
text='\n'.join(trans).rstrip()+'\n';(O/'lift-launch-v3-transcript.txt').write_text(text);(P/'lift-launch-v3-transcript.txt').write_text(text)
shutil.copy2(P/'lift-launch-v3.vtt',O/'lift-launch-v3.vtt')
for suffix in ['.vtt','-transcript.txt']:shutil.copy2(O/('lift-launch-v3'+suffix),R/('lift-launch-v3'+suffix))
# Every long picture hold is explicit; footage evidence and source timestamps remain v2's.
holds=[dict(id=c['id'],start=c['start'],v2Duration=old[c['id']]['duration'],v3Duration=c['duration'],extraSeconds=round(c['duration']-old[c['id']]['duration'],3),reason='Space for recorded narration; original authored animation/playback retained, final state held') for c in plan if c['duration']>old[c['id']]['duration']+.05]
(P/'evidence/retiming.json').write_text(json.dumps(holds,indent=2)+'\n')
print('Transcript, VTT, retiming ledger written')
