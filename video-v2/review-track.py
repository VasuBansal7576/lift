from pathlib import Path
import json,sys,subprocess,math
import numpy as np
from PIL import Image,ImageDraw
P=Path(__file__).resolve().parent;name=sys.argv[1];video=Path(sys.argv[2]);out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
plan=json.loads((P/'edits'/f'{name}.json').read_text())['clips'];frames=out/'frames';frames.mkdir(exist_ok=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(video),'-vf',"select='not(mod(n,30))',scale=480:270",'-fps_mode','vfr',str(frames/'second-%03d.jpg')],check=True)
items=[(p,f'{i}s') for i,p in enumerate(sorted(frames.glob('second-*.jpg')))];cuts=[c['start'] for c in plan[1:]]
for id,offsets in [('calm',[3,6.5]),('repair',[2]),('cloud',[5.5]),('owner',[1.8]),('persona',[2.5]),('guard-hook',[2.25]),('guard-approval',[2]),('flag-cut',[3.5]),('skill-gate-cut',[2.5]),('skill-results-cut',[2.5])]:
 if any(c['id']==id for c in plan):cuts += [next(c['start'] for c in plan if c['id']==id)+d for d in offsets]
seams=[]
for i,t in enumerate(sorted(set(cuts))):
 for j,d in enumerate([-.2,.2]):
  at=max(0,t+d);p=frames/f'cut-{i:02d}-{j}.jpg';subprocess.run(['ffmpeg','-v','error','-y','-ss',str(at),'-i',str(video),'-frames:v','1','-vf','scale=480:270',str(p)],check=True);seams.append((p,f'{at:.2f}s'))
paths=[]
for label,group in [('contact',items),('cuts',seams)]:
 for off in range(0,len(group),20):
  chunk=group[off:off+20];im=Image.new('RGB',(1920,math.ceil(len(chunk)/4)*296),'#222228');d=ImageDraw.Draw(im)
  for i,(p,stamp) in enumerate(chunk):x=i%4*480;y=i//4*296;im.paste(Image.open(p).convert('RGB'),(x,y));d.text((x+8,y+273),stamp,fill='white')
  dest=out/f'{label}-{off//20+1}.jpg';im.save(dest,quality=92);paths.append(str(dest))
raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(video),'-vf','scale=96:54,format=gray','-f','rawvideo','-pix_fmt','gray','-']);a=np.frombuffer(raw,np.uint8).reshape(-1,54,96).astype(np.int16);fraction=np.mean(np.abs(np.diff(a,axis=0))>=90,axis=(1,2));events=np.flatnonzero(fraction>.25)/30;mx=max([sum((events>=t)&(events<t+1)) for t in events] or [0]);report={'track':name,'oneSecondFrames':len(items),'cutFrames':len(seams),'sheets':paths,'flashEngineeringMaxLargeTransitionsPerSecond':int(mx),'scope':'Engineering screen, not clinical certification'};(out/'review.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
