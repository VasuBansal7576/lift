from pathlib import Path
import sys,subprocess,json,hashlib,shutil
P=Path(__file__).resolve().parent;src=Path(sys.argv[1]);dst=Path(sys.argv[2]);dst.parent.mkdir(parents=True,exist_ok=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-map','0:v:0','-map','0:a:0','-c:v','libx264','-profile:v','high','-crf','24','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',str(dst)],check=True)
assert dst.stat().st_size<25*1024**2
print(json.dumps(dict(file=str(dst),bytes=dst.stat().st_size,sha256=hashlib.sha256(dst.read_bytes()).hexdigest())))
