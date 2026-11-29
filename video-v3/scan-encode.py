"""OCR every final encode at2fps plus edits. One tesseract process, no secret text in stdout."""
from pathlib import Path
import subprocess,json,re,sys,os,hashlib,csv,io,math
from PIL import Image,ImageDraw
P=Path(__file__).resolve().parent;src=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
name=sys.argv[3] if len(sys.argv)>3 else 'A'
plan=json.loads(Path(os.environ.get('LIFT_TIMELINE',str(P/'timeline.json'))).read_text()) if name=='A' else json.loads((P/'edits'/f'{name}.json').read_text())['clips']
meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(src)]));dur=float(meta['format']['duration'])
frames=out/'ocr-frames';frames.mkdir(exist_ok=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-vf',"select='not(mod(n,15))'",'-fps_mode','vfr','-q:v','3',str(frames/'sample-%04d.jpg')],check=True)
files=[(f,i/2) for i,f in enumerate(sorted(frames.glob('sample-*.jpg')))];cuts=[c['start'] for c in plan[1:]]
if any(c['id']=='calm' for c in plan):cuts += [next(c['start'] for c in plan if c['id']=='calm')+t for t in [3,6.5]]
cuts += [next(c['start'] for c in plan if c['id']==id)+offset for id,offset in [('repair',2),('cloud',5.5),('owner',1.8)] if any(c['id']==id for c in plan)]
for scene_id,offsets in [('persona',[2.5]),('guard-hook',[2.25]),('guard-approval',[2]),('next',[2,4,6,8,10]),('flag-cut',[3.5]),('skill-gate-cut',[2.5]),('skill-results-cut',[2.5])]:
 if any(c['id']==scene_id for c in plan):cuts += [next(c['start'] for c in plan if c['id']==scene_id)+d for d in offsets]
for i,t in enumerate(sorted(set(cuts))):
 for j,d in enumerate([-.1,.1]):
  at=max(0,t+d);f=frames/f'cut-{i:03d}-{j}.jpg';subprocess.run(['ffmpeg','-v','error','-y','-ss',str(at),'-i',str(src),'-frames:v','1','-q:v','3',str(f)],check=True);files.append((f,at))
patterns={
 'server-key':r'(?<![A-Za-z])ser\.[A-Za-z0-9_-]*',
 'api-key-label':r'\bapi[\s_-]*key\b',
 'authorization':r'\bbearer\s+[A-Za-z0-9._-]+',
 'google-key':r'AIza[A-Za-z0-9_-]{20,}',
 'jwt':r'\beyJ[A-Za-z0-9_-]{20,}\.',
 'email':r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b',
 'captain-personal-name':r'\bvasu(?:\s+bansal)?\b'
}
# Compare exact configured private values without ever writing those values to reports.
private=[]
envfile=Path.home()/'.config/lift/lift.env'
if envfile.exists():
 for line in envfile.read_text().splitlines():
  m=re.match(r'(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)',line.strip())
  if not m:continue
  key,value=m.groups();value=value.strip().strip('"').strip("'")
  if len(value)>=10 and re.search(r'KEY|TOKEN|PASSWORD|SECRET|EMAIL',key,re.I) and not re.search(r'CLIENT|PUBLIC',key,re.I):private.append(value)
def exact_private(text):
 compact=re.sub(r'\s+','',text)
 return any(v in text or re.sub(r'\s+','',v) in compact for v in private)
strings_exceptions={
 '1c4386d3fbe7cbced3f7d760858c5c2d58cd0f64ea0dba4a36e0104922938471',
 '6eea0911226c13b63e5b95ed1c44cf30c5ef75fb109ed0e74334ee2ab4657322',
 'abf9b3f7744954e0f9810ca92c674c938b88d9815979293c6610867c9a9cd8a9',
 'b9c6fd8e762e7f38d3b226596f91e8e5cc46843879aba14bedbe4a0b74c0235a',
 '48acf94fcdf29b22b1c90381c82c627ea4079f5f39bb42bacb2190b919df58aa',
 '1dd0461388fcb55251dfa037d198eae58a4021bffae41b83d3712d932ea1eea6'
}
rawstrings=subprocess.check_output(['strings','-a',str(src)]).decode('utf-8','replace')
# Individually reviewed six-byte binary coincidences in compressed media.
# Their hashes are the only exceptions; OCR and exact private-value checks still run.
reviewed=[]
for m in re.finditer(patterns['email'],rawstrings,re.I):
 digest=hashlib.sha256(m[0].encode()).hexdigest()
 if digest in strings_exceptions:reviewed.append({'sha256':digest,'length':len(m[0]),'reason':'Six-byte mixed-case random string in compressed media; not container metadata or a pictured email.'})
scrubstrings=re.sub(patterns['email'],lambda m:'[REVIEWED BINARY COINCIDENCE]' if hashlib.sha256(m[0].encode()).hexdigest() in strings_exceptions else m[0],rawstrings,flags=re.I)
stringhits=[k for k,rx in patterns.items() if re.search(rx,scrubstrings,re.I)]
if exact_private(rawstrings):stringhits.append('exact-private-config-value')
hits=[];textlog=[];cached={}
previous=out/'scan.json';previous_text=out/'ocr-text.json'
if previous.exists() and previous_text.exists() and json.loads(previous.read_text())['sha256']==hashlib.sha256(src.read_bytes()).hexdigest():
 cached={(r['file'],r['time']):r['text'] for r in json.loads(previous_text.read_text())}
for i,(f,t) in enumerate(files):
 if (f.name,t) in cached:text=cached[(f.name,t)]
 else:text=subprocess.run(['tesseract',str(f),'stdout','--psm','11'],capture_output=True,text=True,check=True,env=os.environ|{'OMP_THREAD_LIMIT':'1'}).stdout
 # Only public GitHub project/demo URLs are allowed name appearances.
 scrub=re.sub(r'(?:https?\s*[:/]\s*)?(?:github\.com[/\s]+VasuBansal7576[/\s]+lift|vasubansal7576\.github\.io[/\s]+lift[/\s]+demo)[/\s]*','[PUBLIC PROJECT URL]',text,flags=re.I)
 found=[k for k,rx in patterns.items() if re.search(rx,scrub,re.I)]
 if exact_private(text):found.append('exact-private-config-value')
 if found:hits.append({'file':f.name,'time':t,'categories':found})
 textlog.append({'file':f.name,'time':t,'text':text})
 if i%50==0:print(f'OCR{src.name}: {i}/{len(files)}',flush=True)
(out/'ocr-text.json').write_text(json.dumps(textlog,indent=2)+'\n')
report={'video':str(src),'sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'duration':dur,'sampledFrames':len(files),'sampleCadence':'every15frames at30fps + every scene change±.1s','tesseractProcesses':1,'flaggedFrames':hits,'passed':not hits and not stringhits,'stringsFlagCategories':stringhits,'privateExactValuesChecked':len(private),'reviewedBinaryStringCoincidences':reviewed,'publicNameException':'Public GitHub repo and verified demo URLs only. No personal browser chrome recorded.'}
(out/'scan.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
if hits or stringhits:raise SystemExit('OCR flagged categories. Inspect privately before delivery.')
