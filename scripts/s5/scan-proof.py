#!/usr/bin/env python3
"""Serial 2 fps OCR + strings scan. Never prints matched secrets; inspect quarantined frames locally."""
import argparse,json,re,subprocess,tempfile,pathlib,shutil,os,hashlib,datetime
p=argparse.ArgumentParser();p.add_argument('paths',nargs='+');p.add_argument('--out',required=True);a=p.parse_args()
patterns=[r'\bser\.',r'Api[- ]?Key',r'\b(?:sk|AIza)[A-Za-z0-9_-]{20,}',r'\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b']
rows=[]
for name in a.paths:
 path=pathlib.Path(name)
 with tempfile.TemporaryDirectory(prefix='lift-s5-ocr-') as tmp:
  if path.suffix.lower() in ['.webm','.mp4']:
   subprocess.run(['ffmpeg','-v','error','-threads','1','-i',str(path),'-vf','fps=2','-threads','1',f'{tmp}/frame-%05d.png'],check=True)
   frames=sorted(pathlib.Path(tmp).glob('*.png'))
  else: frames=[path]
  suspect=[]
  for f in frames:
   env=dict(os.environ,OMP_THREAD_LIMIT='1')
   raw=subprocess.check_output(['tesseract',str(f),'stdout','--psm','11'],stderr=subprocess.DEVNULL,env=env).decode(errors='replace')
   raw=re.sub(r'agent@example\.test','SYNTHETIC_TEST_EMAIL',raw,flags=re.I)
   if any(re.search(pat,raw,re.I) for pat in patterns): suspect.append(f.name)
  raw=subprocess.check_output(['strings',str(path)]).decode(errors='replace')
  raw=re.sub(r'agent@example\.test','SYNTHETIC_TEST_EMAIL',raw,flags=re.I)
  # Encoded video strings can contain arbitrary random bytes; report match classes, never values.
  string_hits=[i for i,pat in enumerate(patterns) if re.search(pat,raw,re.I)]
  row={'file':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'scanned_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'frames_at_2fps':len(frames),'suspect_frames':suspect,'string_pattern_hits':string_hits,'synthetic_email_allowlist':['agent@example.test']}
  rows.append(row);print(json.dumps({'file':path.name,'frames':len(frames),'suspect_count':len(suspect),'strings_classes':string_hits}),flush=True)
pathlib.Path(a.out).write_text(json.dumps(rows,indent=2))
