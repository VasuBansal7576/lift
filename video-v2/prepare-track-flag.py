from pathlib import Path
import subprocess,json
P=Path(__file__).resolve().parent;src=P.parent/'recordings/t3-t4/t3-site-reads-selfhosted-flag.mp4'
rows=[]
for name,start,dur,hold,box in [('cut-flag-allocation',30,.6,2.9,[1000,700,1500,400]),('cut-flag-page',35.5,3.5,1,[660,0,1280,900])]:
 x,y,w,h=box
 subprocess.run(['ffmpeg','-v','error','-y','-ss',str(start),'-t',str(dur),'-i',str(src),'-an','-vf',f'crop={w}:{h}:{x}:{y},fps=30,tpad=stop_mode=clone:stop_duration={hold}','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(P/'assets/footage'/f'{name}.mp4')],check=True)
 rows.append({'asset':f'assets/footage/{name}.mp4','source':str(src.relative_to(P.parent)),'sourceStart':start,'sourceDuration':dur,'finalFrameHold':hold,'crop':box,'scope':'Actual allocation read-back then same visitor checkout; navigation waits omitted, final frame held for legibility. No pixels or state replaced.'})
f=P/'evidence/track-crops.json';old=json.loads(f.read_text());changed={r['asset'] for r in rows};f.write_text(json.dumps([r for r in old if r['asset'] not in changed]+rows,indent=2)+'\n')
