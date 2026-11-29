from pathlib import Path
import subprocess,json
P=Path(__file__).resolve().parent;src=P.parent/'recordings/t3-t4/t4-skill-run.mp4';box=[70,1280,1700,280];x,y,w,h=box
subprocess.run(['ffmpeg','-v','error','-y','-ss','96','-t','1.5','-i',str(src),'-an','-vf',f'crop={w}:{h}:{x}:{y},fps=30,tpad=stop_mode=clone:stop_duration=2.5','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(P/'assets/footage/cut-skill-cleanup.mp4')],check=True)
f=P/'evidence/track-crops.json';old=json.loads(f.read_text());row={'asset':'assets/footage/cut-skill-cleanup.mp4','source':'recordings/t3-t4/t4-skill-run.mp4','sourceStart':96,'sourceDuration':1.5,'finalFrameHold':2.5,'crop':box,'scope':'Actual own-stale-flag receipt, final frame held; subsequent Results navigation omitted.'};f.write_text(json.dumps([r for r in old if r['asset']!=row['asset']]+[row],indent=2)+'\n')
