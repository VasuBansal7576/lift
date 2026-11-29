from pathlib import Path
import subprocess,json,hashlib,sys,shutil
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');R=P.parent/'recordings/launch';name=sys.argv[1];stem='lift-launch-v2' if name=='A' else name+'-v2';src=O/(stem+'.mp4');dst=R/(stem+'-review.mp4')
subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-map','0:v:0','-map','0:a:0','-c:v','libx264','-profile:v','high','-crf','24','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',str(dst)],check=True)
assert dst.stat().st_size<25*1024**2
for ext in ['.vtt','-transcript.txt']:shutil.copy2(O/(stem+ext),R/(stem+ext))
print(json.dumps({'file':str(dst),'sha256':hashlib.sha256(dst.read_bytes()).hexdigest(),'bytes':dst.stat().st_size}))
