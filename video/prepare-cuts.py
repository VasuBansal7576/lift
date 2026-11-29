"""Native crops from existing genuine T3/T4 records; no padded intermediate windows."""
from pathlib import Path
import subprocess,json,hashlib,sys
P=Path(__file__).resolve().parent;R=P.parent;A=P/'assets/footage'
items=[
 ('cut-selfhost','recordings/t3-t4/t3-selfhost-up.mp4',55,6,[70,1070,1380,450]),
 ('cut-flag-allocation','recordings/t3-t4/t3-site-reads-selfhosted-flag.mp4',30,3.5,[1000,780,1500,600]),
 ('cut-flag-page','recordings/t3-t4/t3-site-reads-selfhosted-flag.mp4',34.5,4.5,[660,0,1280,900]),
 ('cut-skill-command','recordings/t3-t4/t4-skill-run.mp4',11,6,[70,250,1600,390]),
 ('cut-skill-gate','recordings/t3-t4/t4-skill-run.mp4',36,8,[70,530,2300,650]),
 ('cut-skill-results','recordings/t3-t4/t4-skill-run.mp4',59,8,[70,810,2100,650]),
 ('cut-skill-approve','recordings/t3-t4/t4-skill-run.mp4',78.5,5,[70,1390,650,72]),
 ('cut-skill-cleanup','recordings/t3-t4/t4-skill-run.mp4',96,4,[70,1280,1700,280]),
]
rows=[]
for name,source,start,dur,(x,y,w,h) in items:
 if name not in ['cut-flag-allocation','cut-flag-page','cut-skill-cleanup']:continue
 meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(R/source)]))['streams'][0];h=min(h,meta['height']-y)//2*2;w=min(w,meta['width']-x)//2*2
 subprocess.run(['ffmpeg','-v','error','-y','-ss',str(start),'-i',str(R/source),'-t',str(dur),'-vf',f'crop={w}:{h}:{x}:{y},fps=30','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(A/f'{name}.mp4')],check=True)
 rows.append({'asset':f'assets/footage/{name}.mp4','source':source,'sourceStart':start,'sourceDuration':dur,'crop':[x,y,w,h]})
ledger=P/'evidence/track-crops.json';old=json.loads(ledger.read_text());changed={r['asset'] for r in rows};rows=[r for r in old if r['asset'] not in changed and r['asset']!='assets/footage/cut-flag.mp4']+rows;ledger.write_text(json.dumps(rows,indent=2)+'\n');print('Prepared',len(rows),'genuine track excerpts')

# Apply the final held-frame excerpts after the general native crops.
for helper in ['prepare-track-flag.py','prepare-track-cleanup.py']:
 subprocess.run([sys.executable,str(P/helper)],check=True)
rows=json.loads((P/'evidence/track-crops.json').read_text())
for row in rows:
 name=Path(row['asset']).stem
 subprocess.run(['ffmpeg','-v','error','-y','-ss','1','-i',str(P/row['asset']),'-frames:v','1','-vf','scale=960:-1',str(Path('/Users/vasu/Desktop/lift-ops/launch/checkpoints')/f'{name}-source.png')],check=True)
