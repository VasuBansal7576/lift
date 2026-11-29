"""Final-file QA. Contact sheets require an editor's actual inspection."""
from pathlib import Path
import sys,json,subprocess,hashlib,math
import numpy as np
from PIL import Image,ImageDraw
P=Path(__file__).resolve().parent;src=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True);plan=json.loads((Path(sys.argv[3]) if len(sys.argv)>3 else P/'timeline.json').read_text())
meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(src)]));dur=float(meta['format']['duration']);frames=out/'frames';frames.mkdir(exist_ok=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-vf','fps=1','-q:v','3',str(frames/'second-%04d.jpg')],check=True)
files=[(f,float(i)) for i,f in enumerate(sorted(frames.glob('second-*')))]
for i,c in enumerate(plan):
 for j,at in enumerate([max(0,c['start']-.1),c['start']+.1,c['start']+c['duration']/2]):
  f=frames/f'cut-{i:02}-{j}.jpg';subprocess.run(['ffmpeg','-v','error','-y','-ss',str(at),'-i',str(src),'-frames:v','1',str(f)],check=True);files.append((f,at))
for prefix,group in [('seconds',[x for x in files if x[0].name.startswith('second')]),('cuts',[x for x in files if x[0].name.startswith('cut')])]:
 for offset in range(0,len(group),20):
  sheet=Image.new('RGB',(1920,1480),'#101015');d=ImageDraw.Draw(sheet)
  for j,(f,t) in enumerate(group[offset:offset+20]):
   im=Image.open(f).resize((480,270));x=j%4*480;y=j//4*296;sheet.paste(im,(x,y));d.text((x+8,y+273),f'{t:.2f}s · {f.name}',fill='white')
  sheet.save(out/f'{prefix}-{offset//20+1:02}.jpg')
# Engineering flash screen: sample every frame, retain severe average luminance excursions.
raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(src),'-an','-vf','scale=96:54,format=gray','-f','rawvideo','-pix_fmt','gray','-']);a=np.frombuffer(raw,dtype=np.uint8).reshape(-1,54,96).astype(np.float32)/255;mean=a.mean((1,2));diff=np.abs(np.diff(mean));events=np.where(diff>.15)[0]/30;maximum=max([sum((events>=t)&(events<t+1)) for t in events],default=0)
report=dict(file=str(src),sha256=hashlib.sha256(src.read_bytes()).hexdigest(),duration=dur,bytes=src.stat().st_size,streams=meta['streams'],flash=dict(method='30fps mean-luminance transitions >0.15; engineering screen, not clinical certification',maximumLargeTransitionsInAnySecond=int(maximum),passScreen=bool(maximum<=3)),contactSheetsInspected=False)
(out/'qa.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='streams'}))
