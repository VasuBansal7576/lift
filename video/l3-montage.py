from pathlib import Path
import subprocess,json
P=Path(__file__).resolve().parent;R=P.parent
# Keep the actual onset and pause from the fresh Flagsmith-evaluated run.
subprocess.run(['ffmpeg','-v','error','-y','-ss','3.0','-i',str(P/'assets/footage/timer-real.mp4'),'-t','3.5','-an','-c:v','libx264','-preset','fast','-crf','17','-threads','2',str(P/'assets/footage/timer-tight.mp4')],check=True)
# Thin indicators genuinely become larger squares; only waiting time is sped up.
subprocess.run(['ffmpeg','-v','error','-y','-ss','4','-i',str(R/'recordings/s4/targets.mp4'),'-t','7','-vf','crop=400:180:450:310,setpts=(PTS-STARTPTS)/2,fps=30','-an','-c:v','libx264','-preset','fast','-crf','17','-threads','2',str(P/'assets/footage/motor-tight.mp4')],check=True)
(P/'evidence/l3-montage.json').write_text(json.dumps({'timer':{'asset':'assets/footage/timer-tight.mp4','source':'assets/footage/timer-real.mp4','start':3.0,'duration':3.5,'proof':'evidence/timer-real.json'},'motor':{'asset':'assets/footage/motor-tight.mp4','source':'recordings/s4/targets.mp4','start':4,'sourceDuration':7,'crop':[450,310,400,180],'playbackRate':2,'outputDuration':3.5,'scope':'Waiting sped up. Actual size change and original UI retained.'}},indent=2)+'\n')
