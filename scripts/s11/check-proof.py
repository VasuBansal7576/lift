#!/usr/bin/env python3
"""Sample at ~2 fps plus scene changes; one OCR process; never print a matched secret."""
import json,os,pathlib,re,subprocess,sys
def check(source_path):
    source=pathlib.Path(source_path);base=source.parent/(source.stem+'-secret-scan');base.mkdir(exist_ok=True)
    subprocess.run(['ffmpeg','-y','-hide_banner','-loglevel','error','-threads','1','-i',str(source),'-vf',"select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.5)+gt(scene,0.25)',scale=1280:-1",'-fps_mode','vfr','-threads','1',str(base/'frame-%05d.png')],check=True)
    pattern=re.compile(r'\bser\.[A-Za-z0-9_.-]+|Api[- ]?Key|AIza[A-Za-z0-9_-]{20,}|\bsk-[A-Za-z0-9_-]{16,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}',re.I)
    hits=[];frames=sorted(base.glob('frame-*.png'))
    for f in frames:
     text=subprocess.check_output(['tesseract',str(f),'stdout','--psm','11'],stderr=subprocess.DEVNULL,text=True,env={**os.environ,'OMP_THREAD_LIMIT':'1','OMP_NUM_THREADS':'1'})
     if pattern.search(text):hits.append(f.name)
    # Kept standalone screenshots and speech transcripts are also part of the proof.
    prefix='native-' if source.name.startswith('native-') else source.name.split('-instant')[0]
    for f in source.parent.glob(prefix+'*'):
     if f.suffix=='.txt':text=f.read_text()
     elif f.suffix=='.png':text=subprocess.check_output(['tesseract',str(f),'stdout','--psm','11'],stderr=subprocess.DEVNULL,text=True,env={**os.environ,'OMP_THREAD_LIMIT':'1','OMP_NUM_THREADS':'1'})
     else:continue
     if pattern.search(text):hits.append(f.name)
    report={'source':source.name,'frames':len(frames),'sampling':'~2 fps plus scene changes','ocrProcesses':1,'flaggedFiles':hits,'passed':not hits}
    (base/'scan.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
    return not hits

passed=True
for path in sys.argv[1:]:
    passed=check(path) and passed
sys.exit(0 if passed else 1)
