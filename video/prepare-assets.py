from pathlib import Path
import subprocess,json,shutil,os,time
ROOT=Path(__file__).resolve().parent; REPO=ROOT.parent
OPS=Path('/Users/vasu/Desktop/lift-ops/launch'); OPS.mkdir(exist_ok=True)
items=[
 ('owner','recordings/s2/owner-approve-undo.mp4',0,6,(240,940,1400,780)),
 ('approve-owner','recordings/s2/owner-approve-undo.mp4',24,5,(240,690,1400,650)),
 ('undo-owner','recordings/s2/owner-approve-undo.mp4',46,4,(240,690,1400,650)),
 ('scan','recordings/s2/worker-real-site.mp4',10,6,(260,350,750,660)),
 ('calm','recordings/s4/overload.mp4',0,10,(70,300,1100,690)),
 ('targets','recordings/s4/targets.mp4',5,8,(385,270,600,450)),
 ('banner','recordings/s4/banner.mp4',3,4,(990,0,280,590)),
 ('selfhost','recordings/t3-t4/t3-selfhost-up.mp4',56,6,(70,1120,1100,660)),
 ('flag','recordings/t3-t4/t3-site-reads-selfhosted-flag.mp4',30,11,(70,500,1700,600)),
 ('skill','recordings/t3-t4/t4-skill-run.mp4',36,12,(70,530,1700,840)),
 ('skill-results','recordings/t3-t4/t4-skill-run.mp4',59,10,(70,810,1550,650)),
 ('skill-approve','recordings/t3-t4/t4-skill-run.mp4',77,9,(70,920,1550,700)),
 ('human-approve','recordings/s3/approve.mp4',16,10,(0,125,800,530)),
 ('agent','recordings/s5/agent-side-by-side.webm',6,4,(650,350,610,450)),
 ('talk','recordings/s6/talk-to-buy.webm',7,4,(130,465,1000,600)),
 ('guard','recordings/s5/deploy-guard.webm',22,4,(70,315,1200,600)),
]
ledger=[]
for name,src,start,dur,roi in items:
 target=ROOT/'assets/footage'/f'{name}.mp4'
 if target.exists(): continue
 # hard serial, nice, bounded threads; clamp crop to real source.
 while os.getloadavg()[0]>8: time.sleep(20)
 meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',str(REPO/src)]))['streams'][0]
 x,y,w,h=roi; w=min(w,meta['width']-x);h=min(h,meta['height']-y)
 vf=f'crop={w//2*2}:{h//2*2}:{x}:{y},scale=1440:780:force_original_aspect_ratio=decrease,pad=1440:780:(ow-iw)/2:(oh-ih)/2:color=0x101016,fps=30'
 subprocess.run(['nice','-n','15','ffmpeg','-v','error','-y','-threads','2','-ss',str(start),'-i',str(REPO/src),'-t',str(dur),'-vf',vf,'-an','-c:v','libx264','-preset','fast','-crf','20','-threads','2','-pix_fmt','yuv420p',str(target)],check=True)
 ledger.append(dict(asset=str(target.relative_to(ROOT)),source=src,start=start,duration=dur,crop=[x,y,w,h]))
 print(name,flush=True)
 # frame for source contact sheet
 subprocess.run(['nice','-n','15','ffmpeg','-v','error','-y','-ss','1','-i',str(target),'-frames:v','1',str(ROOT/'assets/stills'/f'{name}.jpg')],check=True)
for name,src in [('cloud','recordings/s3/cloud-completed.png'),('allocation','recordings/s3/cloud-allocation.png'),('drafts','recordings/s3/gemini-gate.png'),('generations','recordings/s3/three-generations.png'),('banner-still','recordings/s4/banner-320-200.png'),('passport','recordings/s8/passport-dark-100.png'),('flower','docs/evidence/s2/local-vision/sample-2af65c6ea12337b28664.png')]:
 shutil.copy2(REPO/src,ROOT/'assets/stills'/f'{name}.png')
 ledger.append(dict(asset=f'assets/stills/{name}.png',source=src,unaltered=True))
(ROOT/'evidence/asset-ledger.json').write_text(json.dumps(ledger,indent=2)+'\n')
