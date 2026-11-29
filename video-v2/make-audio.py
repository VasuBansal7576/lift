from pathlib import Path
import numpy as np,json,subprocess,wave
P=Path(__file__).resolve().parent
RATE=48000; PLAN=json.loads((P/'timeline.json').read_text()); DUR=max(x['start']+x['duration'] for x in PLAN)

def decode(path):
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-f','f32le','-ar',str(RATE),'-ac','2','-'])
 return np.frombuffer(raw,dtype='<f4').reshape(-1,2).copy()
def save(path,x):
 with wave.open(str(path),'wb') as w:
  w.setnchannels(2);w.setsampwidth(2);w.setframerate(RATE);w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
def place(out,x,start,gain=1):
 a=round(start*RATE);n=min(len(x),len(out)-a)
 if n>0:out[a:a+n]+=x[:n]*gain
music=decode(P/'assets/audio/digital-lemonade.mp3')
x=np.zeros((round(DUR*RATE),2),dtype=np.float32)
start=round(3.475*RATE);n=min(len(music),len(x)-start)
# Tense low-passed music opens into the unfiltered groove at the reveal.
raw=music[:n];low=decode(P/'assets/audio/digital-lemonade.mp3')[:n]
# ffmpeg performs the filter locally and deterministically.
lo_raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(P/'assets/audio/digital-lemonade.mp3'),'-af','lowpass=f=450','-f','f32le','-ar',str(RATE),'-ac','2','-'])
low=np.frombuffer(lo_raw,dtype='<f4').reshape(-1,2)[:n]
t=np.arange(n)/RATE+3.475
blend=np.clip((t-29.5)/.5,0,1)[:,None]
bed=low*(1-blend)+raw*blend
proof_start=next(c['start'] for c in PLAN if c['id']=='unseen');next_start=next(c['start'] for c in PLAN if c['id']=='honest')
gain=np.where(t<30,.25,np.where(t<proof_start,.52,np.where(t<next_start,.39,.48)))
gain*=np.clip((t-3.475)/1.5,0,1)*np.clip((DUR-t)/3,0,1)
x[start:start+n]=bed*gain[:,None]
# Use the actual track ending for the final lockup, on the detected half-second grid.
outro_len=8*RATE;source_start=max(0,round(((len(music)/RATE-8)-.025)*2)/2+.025);j=round(source_start*RATE)
outro=np.zeros((outro_len,2),np.float32);segment=music[j:j+outro_len];outro[:len(segment)]=segment
at=round((DUR-8)*RATE);blendout=np.clip(np.arange(outro_len)/(RATE*.5),0,1)[:,None]
x[at:]=x[at:]*(1-blendout)+outro*.5*blendout
speech=[]
repair_start=next(c['start'] for c in PLAN if c['id']=='repair')
specs=[('before',.2,P/'assets/audio/screenreader-before.wav',P/'evidence/speech-before.txt')]
if (P/'assets/audio/s11-before.wav').exists():
 specs += [('s11-before',repair_start+.25,P/'assets/audio/s11-before.wav',P/'evidence/s11/speech-before-excerpt.txt'),('s11-after',repair_start+2.25,P/'assets/audio/s11-after.wav',P/'evidence/s11/speech-after-excerpt.txt')]
else:specs += [('after',repair_start+.75,P/'assets/audio/screenreader-after.wav',P/'evidence/speech-after.txt')]
for name,at,path,words in specs:
 z=decode(path);peak=np.max(np.abs(z));z*=.62/max(peak,.001)
 a=round(max(0,at-.15)*RATE);b=min(len(x),round((at+len(z)/RATE+.3)*RATE));env=np.full(b-a,.355,dtype=np.float32);attack=min(round(.15*RATE),len(env));release=min(round(.3*RATE),len(env));env[:attack]=np.linspace(1,.355,attack);env[-release:]=np.linspace(.355,1,release);x[a:b]*=env[:,None]
 place(x,z,at);speech.append(dict(type='screen-reader',name=name,start=at,end=at+len(z)/RATE,text=words.read_text().strip()))
# Synthesized SFX: fixed seed, quiet short transients, original signal code.
rng=np.random.default_rng(10)
def thud():
 tt=np.arange(int(.65*RATE))/RATE;phase=2*np.pi*(65*tt-25*tt**2);mono=np.sin(phase)*np.exp(-tt*10)*.23
 return np.repeat(mono[:,None],2,axis=1)
def whoosh():
 tt=np.arange(int(.5*RATE))/RATE;noise=rng.normal(0,1,len(tt));smooth=np.convolve(noise,np.ones(12)/12,mode='same');env=np.sin(np.pi*tt/.5)**2
 return np.repeat((smooth*env*.17)[:,None],2,axis=1)
def tick():
 tt=np.arange(int(.1*RATE))/RATE;mono=(np.sin(2*np.pi*1700*tt)+np.sin(2*np.pi*2400*tt))*.025*np.exp(-tt*65)
 return np.repeat(mono[:,None],2,axis=1)
for at in [c['start'] for c in PLAN if c['id'] in ['reveal','engine','guard-hook','guard-score','guard-route','unseen','end']]+[5]:place(x,thud(),at)
for at in [.2,.65,1.1,1.55,2.0]:place(x,thud(),at,.18)
for at in [c['start']-.3 for c in PLAN if c['id'] in ['url','repair','drafts','persona','guard-native','cloud']]:place(x,whoosh(),at)
for at in [next(c['start'] for c in PLAN if c['id']=='drafts')+.5+i*.1 for i in range(10)]+[next(c['start'] for c in PLAN if c['id']=='approve')+2.5]:place(x,tick(),at)
save(P/'assets/audio/mix-A-unmastered.wav',x)
save(P/'assets/audio/sfx-thud.wav',thud());save(P/'assets/audio/sfx-whoosh.wav',whoosh());save(P/'assets/audio/sfx-tick.wav',tick())
(P/'evidence/speech-timing.json').write_text(json.dumps(speech,indent=2)+'\n')
# Two-pass loudness, explicit target and true-peak cap.
first=subprocess.run(['nice','-n','15','ffmpeg','-v','info','-i',str(P/'assets/audio/mix-A-unmastered.wav'),'-af','loudnorm=I=-14:TP=-1:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
rawlog=first.stderr;data=json.loads(rawlog[rawlog.rfind('{'):rawlog.rfind('}')+1])
af=f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={data['input_i']}:measured_TP={data['input_tp']}:measured_LRA={data['input_lra']}:measured_thresh={data['input_thresh']}:offset={data['target_offset']}:linear=true:print_format=json"
second=subprocess.run(['nice','-n','15','ffmpeg','-v','info','-y','-i',str(P/'assets/audio/mix-A-unmastered.wav'),'-af',af,'-ar',str(RATE),'-c:a','pcm_s16le',str(P/'assets/audio/mix-A.wav')],capture_output=True,text=True,check=True)
(P/'evidence/loudness-mix.log').write_text(rawlog+'\nSECOND PASS\n'+second.stderr)
print('Wrote Mix A and exact diegetic timing.',speech)
