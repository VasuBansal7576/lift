"""Synthesize in scene-sized breaths. Fit pace by re-synthesis, never stretch audio."""
from pathlib import Path
import os,json,subprocess
import numpy as np,soundfile as sf
from voices import engine
P=Path(__file__).resolve().parent;O=Path(os.environ.get('LIFT_V3_OPS','/Users/vasu/Desktop/lift-ops/launch/v3'))
A=P/'assets/audio/narrator';A.mkdir(exist_ok=True)
spec=json.loads((P/'script.json').read_text());v=json.loads((P/'evidence/voice-auditions.json').read_text())['selected'];k=engine();rows=[];at=0
for c in spec:
 c=c.copy();text=c['text'];dur=0
 if text:
  raw=A/(c['id']+'-raw.wav');dst=A/(c['id']+'.wav');speed=.9
  a,sr=k.create(text,voice=v,speed=speed,lang='en-gb' if v.startswith('b') else 'en-us')
  target=len(text.split())/155*60
  speed*=len(a)/sr/target
  a,sr=k.create(text,voice=v,speed=speed,lang='en-gb' if v.startswith('b') else 'en-us');sf.write(raw,a,sr)
  subprocess.run(['ffmpeg','-v','error','-y','-i',str(raw),'-af','highpass=f=70,lowpass=f=11000,equalizer=f=3000:t=q:w=1:g=1.2,acompressor=threshold=0.12:ratio=2:attack=20:release=160:makeup=1.25','-ar','48000',str(dst)],check=True)
  dur=sf.info(dst).duration;c.update(voice=v,voiceSeconds=dur,ttsSpeed=speed,wpm=len(text.split())/dur*60)
  raw.unlink()
 c['start']=round(at,3);c['duration']=round(max(c['min'],dur+.75),3);c['speechStart']=round(at+.3,3) if text else None
 rows.append(c);at+=c['duration'];print(c['id'],c['duration'],flush=True)
assert at<=180,at
(P/'timeline.json').write_text(json.dumps(rows,indent=2)+'\n');print('TOTAL',at)
