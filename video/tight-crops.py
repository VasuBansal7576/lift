from pathlib import Path
import subprocess,json,os,time
P=Path(__file__).resolve().parent;R=P.parent
items=[
 ('approve-tight','recordings/s3/approve.mp4',14,6,(12,140,690,145)),
 ('calm-tight','recordings/s4/overload.mp4',0,8,(70,290,790,235)),
 ('owner-tight','recordings/s2/owner-approve-undo.mp4',24,6,(240,690,1300,260)),
 ('skill-tight','recordings/t3-t4/t4-skill-run.mp4',77,6,(70,1220,1500,315)),
 ('scan-tight','recordings/s2/worker-real-site.mp4',10,5,(280,360,960,500)),
 ('skill-command','recordings/t3-t4/t4-skill-run.mp4',11,6,(70,250,1600,390)),
]
rows=[]
for name,source,start,dur,(x,y,w,h) in items:
 while os.getloadavg()[0]>8:time.sleep(20)
 dest=P/'assets/footage'/f'{name}.mp4'
 subprocess.run(['nice','-n','15','ffmpeg','-v','error','-y','-threads','2','-ss',str(start),'-i',str(R/source),'-t',str(dur),'-vf',f'crop={w//2*2}:{h//2*2}:{x}:{y},fps=30','-an','-c:v','libx264','-crf','17','-preset','fast','-threads','2','-pix_fmt','yuv420p',str(dest)],check=True)
 rows.append(dict(asset=str(dest.relative_to(P)),source=source,start=start,duration=dur,crop=[x,y,w,h],purpose='Tight real control crop for legible cinematic camera move'))
 print(name,flush=True)
subprocess.run(['nice','-n','15','ffmpeg','-v','error','-y','-i',str(P/'assets/stills/allocation.png'),'-vf','crop=680:250:2220:1100','-frames:v','1',str(P/'assets/stills/allocation-weight.png')],check=True)
rows.append(dict(asset='assets/stills/allocation-weight.png',source='recordings/s3/cloud-allocation.png',crop=[2220,1100,680,250]))
(P/'evidence/tight-crop-ledger.json').write_text(json.dumps(rows,indent=2)+'\n')
