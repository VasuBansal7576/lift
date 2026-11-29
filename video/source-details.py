from pathlib import Path
import subprocess
P=Path(__file__).resolve().parent;R=P.parent;O=Path('/Users/vasu/Desktop/lift-ops/launch/checkpoints')
for name,src,at in [('time-pressure-4','recordings/s4/time-pressure.mp4',4),('time-pressure-8','recordings/s4/time-pressure.mp4',8),('targets-6','recordings/s4/targets.mp4',6),('targets-9','recordings/s4/targets.mp4',9)]:
 subprocess.run(['ffmpeg','-v','error','-y','-ss',str(at),'-i',str(R/src),'-frames:v','1',str(O/(name+'.png'))],check=True)
