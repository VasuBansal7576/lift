"""Local matched auditions; UTMOS22 strong + Whisper small.en, CPU two threads."""
from pathlib import Path
import json,os,re,hashlib
import numpy as np,soundfile as sf,onnxruntime as ort
from kokoro_onnx import Kokoro
P=Path(__file__).resolve().parent
O=Path(os.environ.get('LIFT_V3_OPS','/Users/vasu/Desktop/lift-ops/launch/v3'));A=O/'voice-auditions';A.mkdir(parents=True,exist_ok=True)
TEXT='Your checkout looks fine, until you try it without a mouse. Give Lift a page, review the proposed repairs, and keep the changes that help. This experiment uses simulated traffic. The next test is with real people.'
VOICES=['af_heart','af_bella','am_michael','am_fenrir','bf_emma','bm_george']
def engine():
 s=ort.SessionOptions();s.intra_op_num_threads=2;s.inter_op_num_threads=1
 return Kokoro.from_session(ort.InferenceSession(str(Path.home()/'.cache/hyperframes/tts/models/kokoro-v1.0.onnx'),sess_options=s,providers=['CPUExecutionProvider']),str(Path.home()/'.cache/hyperframes/tts/voices/voices-v1.0.bin'))
def norm(s):return re.findall(r"[a-z0-9]+",s.lower().replace('’',"'"))
def wer(ref,hyp):
 r,h=norm(ref),norm(hyp);d=list(range(len(h)+1))
 for i,a in enumerate(r):
  z=[i+1]
  for j,b in enumerate(h):z.append(min(z[-1]+1,d[j+1]+1,d[j]+(a!=b)))
  d=z
 return d[-1]/len(r)
if __name__=='__main__':
 import torch
 from faster_whisper import WhisperModel
 torch.set_num_threads(2);torch.set_num_interop_threads(1)
 k=engine()
 for v in VOICES:
  f=A/(v+'.wav')
  if not f.exists():
   a,sr=k.create(TEXT,voice=v,speed=.92,lang='en-gb' if v.startswith('b') else 'en-us');sf.write(f,a,sr)
 del k
 predictor=torch.hub.load('tarepan/SpeechMOS:v1.2.0','utmos22_strong',trust_repo=True).cpu().eval()
 w=WhisperModel(os.environ.get('LIFT_WHISPER_MODEL','/Users/vasu/Desktop/lift-ops/launch/v3/whisper-small.en'),device='cpu',compute_type='int8',cpu_threads=2,num_workers=1)
 rows=[]
 for v in VOICES:
  f=A/(v+'.wav');a,sr=sf.read(f,dtype='float32')
  with torch.inference_mode():mos=float(predictor(torch.from_numpy(a).unsqueeze(0),sr).item())
  seg,_=w.transcribe(str(f),language='en',beam_size=5);transcript=' '.join(s.text.strip() for s in seg)
  row=dict(voice=v,predictedMOS=mos,WER=wer(TEXT,transcript),transcript=transcript,seconds=len(a)/sr,sha256=hashlib.sha256(f.read_bytes()).hexdigest());rows.append(row);print(json.dumps(row),flush=True)
 # Highest naturalness among intelligible voices; WER breaks a tie, not a fabricated blended score.
 eligible=[r for r in rows if r['WER']<=.05];assert eligible,'No intelligible voice passed'
 selected=max(eligible,key=lambda r:(r['predictedMOS'],-r['WER']))['voice']
 data=dict(predictor='UTMOS22 strong / tarepan/SpeechMOS:v1.2.0',ASR='faster-whisper small.en int8 CPU',text=TEXT,selectionRule='Highest predicted MOS among WER <= 5%; WER breaks exact ties',selected=selected,voices=rows,limits='Automatic naturalness proxy, not human MOS or listening approval. One matched passage, no claim of statistical superiority.')
 (P/'evidence/voice-auditions.json').write_text(json.dumps(data,indent=2)+'\n');(A/'results.json').write_text(json.dumps(data,indent=2)+'\n')
 print('SELECTED',selected,flush=True)
