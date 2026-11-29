from pathlib import Path
import json,os,subprocess,re
import numpy as np,soundfile as sf
from faster_whisper import WhisperModel
from voices import wer
P=Path(__file__).resolve().parent;plan=json.loads((P/'timeline.json').read_text());sr=48000;D=plan[-1]['start']+plan[-1]['duration'];N=round(D*sr)
def decode(f):return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(f),'-f','f32le','-ar',str(sr),'-ac','2','-']),dtype='<f4').reshape(-1,2).copy()
def place(x,z,t):
 i=round(t*sr);n=min(len(z),len(x)-i);x[i:i+n]+=z[:n]
music=decode(P/'assets/audio/digital-lemonade.mp3');bed=np.zeros((N,2),np.float32);start=round(3.475*sr);n=min(len(music),N-start);bed[start:start+n]=music[:n]*.45
# Preserve existing cinematic arc, with the track's own resolved ending.
fade=np.minimum(np.arange(N)/sr/2,(D-np.arange(N)/sr)/3).clip(0,1);bed*=fade[:,None]
z=music[-8*sr:];blend=np.minimum(np.arange(len(z))/sr/.6,1)[:,None];bed[-len(z):]=bed[-len(z):]*(1-blend)+z*.45*blend*fade[-len(z):,None]
voice=np.zeros_like(bed);ranges=[];caps=[];asr=[]
w=WhisperModel(os.environ.get('LIFT_WHISPER_MODEL','/Users/vasu/Desktop/lift-ops/launch/v3/whisper-small.en'),device='cpu',compute_type='int8',cpu_threads=2,num_workers=1)
for c in plan:
 if not c['text']:continue
 f=P/'assets/audio/narrator'/(c['id']+'.wav');a=decode(f);t=c['speechStart'];a*=.48/max(np.max(np.abs(a)),.001);place(voice,a,t);ranges.append((t,t+len(a)/sr))
 segments,_=w.transcribe(str(f),language='en',word_timestamps=True,beam_size=5)
 words=[dict(text=wd.word.strip(),start=t+wd.start,end=t+wd.end) for seg in segments for wd in seg.words];hyp=' '.join(x['text'] for x in words);error=wer(c['text'],hyp)
 asr.append(dict(id=c['id'],reference=c['text'],transcript=hyp,WER=error,words=words));print(c['id'],error,hyp,flush=True)
 # Caption actual transcribed words; small typography-only canonicalizations have no timing effect.
 for i in range(0,len(words),6):
  group=words[i:i+6];caps.append(dict(start=round(group[0]['start'],3),end=round(max(group[-1]['end'],group[0]['start']+.2),3),text=re.sub(r'\bLyft\b','Lift',' '.join(z['text'] for z in group))))
# Source-based diegetic captions from unchanged speech assets, no narrator over these.
repair=next(c for c in plan if c['id']=='repair')
for name,t,txt in [('s11-before',repair['start']+.25,'link. link.'),('s11-after',repair['start']+2.25,'Try it live!, link. fiddle, link.')]:
 a=decode(P/'assets/audio'/(name+'.wav'));a*=.58/max(np.max(np.abs(a)),.001);place(voice,a,t);ranges.append((t,t+len(a)/sr));caps.append(dict(start=t,end=t+len(a)/sr,text=txt))
# 10dB duck under each speech region, with 150ms attack and 350ms release.
env=np.ones(N,np.float32)
for a,b in ranges:
 i=max(0,round((a-.15)*sr));j=min(N,round((b+.35)*sr));aa=max(i,round(a*sr));bb=min(j,round(b*sr));e=np.full(j-i,10**(-10/20),np.float32)
 e[:aa-i]=np.linspace(1,10**(-10/20),aa-i);e[bb-i:]=np.linspace(10**(-10/20),1,j-bb);env[i:j]=np.minimum(env[i:j],e)
bed*=env[:,None]
# Deterministic quiet room-tone floor, not fabricated human breaths.
rng=np.random.default_rng(17);noise=rng.normal(0,1,N).astype(np.float32);noise=np.convolve(noise,np.ones(8,dtype=np.float32)/8,mode='same');noise*=10**(-62/20)/np.sqrt(np.mean(noise**2));room=np.repeat(noise[:,None],2,axis=1)
x=bed+voice+room
# Keep the complete 0–10s v2 cold open, without a new voice or sound edit.
cold=P/'assets/audio/cold-open-v2.wav'
if not cold.exists():subprocess.run(['ffmpeg','-v','error','-y','-i',str(P.parent/'video-v2/assets/audio/mix-A.m4a'),'-t','10','-c:a','pcm_f32le',str(cold)],check=True)
original=decode(cold);x[:10*sr]=original[:10*sr]
# Action accents stay quiet and source-driven.
for c in plan:
 if c['id'] in ['reveal','drafts','engine','guard-hook','unseen','end']:place(x,decode(P/'assets/audio/sfx-thud.wav')*.7,c['start'])
sf.write(P/'assets/audio/narration-only.wav',voice,sr);sf.write(P/'assets/audio/mix-v3.wav',x,sr)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(P/'assets/audio/mix-v3.wav'),'-c:a','aac','-b:a','320k',str(P/'assets/audio/mix-v3.m4a')],check=True)
caps.append(dict(start=.2,end=2.2436875,text='textbox. textbox. textbox. textbox. checkbox.'))
caps.sort(key=lambda c:c['start']);(P/'captions.json').write_text(json.dumps(caps,indent=2)+'\n');(P/'evidence/asr-source.json').write_text(json.dumps(asr,indent=2)+'\n')
def stamp(t):
 ms=round(t*1000);return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02}.{ms%1000:03}'
(P/'lift-launch-v3.vtt').write_text('WEBVTT\n\n'+'\n\n'.join(f'{i+1}\n{stamp(c["start"])} --> {stamp(c["end"])}\n{c["text"]}' for i,c in enumerate(caps))+'\n')
print('source WER',sum(wer(a['reference'],a['transcript'])*len(a['reference'].split()) for a in asr)/sum(len(a['reference'].split()) for a in asr))
