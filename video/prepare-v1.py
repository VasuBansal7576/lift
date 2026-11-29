from pathlib import Path
import subprocess,json,hashlib
from PIL import Image,ImageDraw
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch/checkpoints')
def ff(a):subprocess.run(['ffmpeg','-v','error','-y']+a,check=True)
proof=json.loads((P/'evidence/live-demo.json').read_text());at=proof['events'][1]['at']+.2;src=P/'assets/raw/live-demo/continuous.webm';dest=P/'assets/footage/live-xray.mp4'
ff(['-ss',str(at),'-i',str(src),'-t','5','-vf','crop=650:230:420:595,fps=30','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)])
proof['sourceSHA256']=hashlib.sha256(src.read_bytes()).hexdigest();proof['filmCrop']=[420,595,650,230];proof['filmSourceStart']=at;proof['filmDuration']=5;(P/'evidence/live-demo.json').write_text(json.dumps(proof,indent=2)+'\n')
ff(['-ss','1.5','-i',str(P/'assets/footage/skill-tight.mp4'),'-t','6','-vf','trim=duration=3.2,crop=600:72:0:170,fps=30,tpad=stop_mode=clone:stop_duration=2.8','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p',str(P/'assets/footage/skill-approval-line.mp4')])
# Source-frame visual checks before the expensive full render.
for name,asset,times in [('s11-speed','s11-speed',[.4,3,7,9]),('s11-hear','s11-hear-before',[.5]),('s11-after','s11-hear-after',[1]),('motor','motor-tight',[0,1,2,3]),('live','live-xray',[0,2,4]),('skill','skill-approval-line',[0,2,4])]:
 for i,t in enumerate(times):ff(['-ss',str(t),'-i',str(P/'assets/footage'/f'{asset}.mp4'),'-frames:v','1','-vf','scale=800:-1',str(O/f'source-{name}-{i}.png')])
