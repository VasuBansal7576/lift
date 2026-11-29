from pathlib import Path
import subprocess,json,hashlib,sys,shutil
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');R=P.parent/'recordings/launch';R.mkdir(parents=True,exist_ok=True)
name=sys.argv[1];stem='lift-launch-A' if name=='A' else name;src=O/f'{stem}.mp4';dest=R/f'{stem}-review.mp4'
subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-map','0:v:0','-map','0:a:0','-c:v','libx264','-profile:v','high','-crf','24','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',str(dest)],check=True)
if dest.stat().st_size>25*1024**2:raise SystemExit('Review copy exceeds25MiB')
for suffix in ['.vtt','-transcript.txt']:shutil.copy2(O/f'{stem}{suffix}',R/f'{stem}{suffix}')
print(json.dumps({'file':str(dest),'bytes':dest.stat().st_size,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()}))
