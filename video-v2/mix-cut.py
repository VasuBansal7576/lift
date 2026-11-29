from pathlib import Path
import numpy as np,json,subprocess,wave,sys,os
P=Path(__file__).resolve().parent;RATE=48000
name=sys.argv[1];plan=json.loads((P/'edits'/f'{name}.json').read_text());dur=plan['duration']
def decode(path,af=None):
 args=['ffmpeg','-v','error','-i',str(path)]
 if af:args+=['-af',af]
 args+=['-f','f32le','-ar',str(RATE),'-ac','2','-']
 return np.frombuffer(subprocess.check_output(args),dtype='<f4').reshape(-1,2).copy()
def add(out,z,at,gain=1):
 a=round(at*RATE);n=min(len(z),len(out)-a)
 if n>0:out[a:a+n]+=z[:n]*gain
x=np.zeros((round(dur*RATE),2),np.float32);start=round(3.475*RATE);n=len(x)-start
m=decode(P/'assets/audio/digital-lemonade.mp3')[:n];lo=decode(P/'assets/audio/digital-lemonade.mp3','lowpass=f=450')[:n]
t=np.arange(n)/RATE+3.475;blend=np.clip((t-9.5)/.5,0,1)[:,None];gain=np.where(t<10,.25,.48)*np.clip((t-3.475)/1.5,0,1)*np.clip((dur-t)/3,0,1)
x[start:]=(lo*(1-blend)+m*blend)*gain[:,None]
z=decode(P/'assets/audio/screenreader-before.wav');z*=.62/max(np.max(abs(z)),.001);add(x,z,.2)
# Use the music's real outro on every track cut.
full=decode(P/'assets/audio/digital-lemonade.mp3');endlen=7*RATE;j=max(0,len(full)-endlen);fade=np.clip(np.arange(endlen)/(RATE*.5),0,1)[:,None]
x[-endlen:]=x[-endlen:]*(1-fade)+full[j:j+endlen]*.48*fade
voice=json.loads((P/'evidence/speech-timing.json').read_text());master=json.loads((P/'timeline.json').read_text());repair=next(c['start'] for c in master if c['id']=='repair')
for c in plan['clips']:
 if c['id']=='repair':
  for v in voice:
   if v['name']=='before':continue
   at=c['start']+v['start']-repair;z=decode(P/'assets/audio'/f"{v['name']}.wav");z*=.62/max(np.max(abs(z)),.001);aa=round(max(0,at-.15)*RATE);bb=min(len(x),round((at+len(z)/RATE+.3)*RATE));x[aa:bb]*=.355;add(x,z,at)
for c in plan['clips']:
 if c['id'] in ['gate','cloud','engine','end']:
  add(x,decode(P/'assets/audio/sfx-thud.wav'),c['start'],.6)
 if c['id'] in ['rollout','approve','owner']:
  add(x,decode(P/'assets/audio/sfx-whoosh.wav'),c['start'],.6)
raw=P/'assets/audio'/f'mix-{name}-unmastered.wav'
with wave.open(str(raw),'wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(RATE);w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
a=subprocess.run(['nice','-n','15','ffmpeg','-v','info','-i',str(raw),'-af','loudnorm=I=-14:TP=-1:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
d=json.loads(a.stderr[a.stderr.rfind('{'):a.stderr.rfind('}')+1]);af=f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}:linear=true:print_format=json"
b=subprocess.run(['nice','-n','15','ffmpeg','-v','info','-y','-i',str(raw),'-af',af,'-ar','48000','-c:a','aac','-b:a','320k',str(P/'assets/audio'/f'mix-{name}.m4a')],capture_output=True,text=True,check=True)
(P/'evidence'/f'loudness-{name}-mix.log').write_text(a.stderr+'\nSECOND PASS\n'+b.stderr)
raw.unlink();print(name,dur,'seconds')
