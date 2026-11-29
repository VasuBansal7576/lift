from pathlib import Path
from PIL import Image
import subprocess,json,hashlib
P=Path(__file__).resolve().parent;R=P.parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');items=[]
def still(src,name,box):
 src=Path(src);dst=P/'assets/stills'/name;Image.open(src).crop(box).save(dst)
 items.append({'asset':str(dst.relative_to(P)),'source':str(src),'sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'cropBox':box,'operation':'Exact native pixels, crop only'})
def clip(src,name,start,length,box,hold=0,outlen=None,middleHold=0):
 src=Path(src);dst=P/'assets/footage'/name;x,y,w,h=box
 vf=f'crop={w}:{h}:{x}:{y},fps=30'
 if outlen:vf+=f',setpts={(outlen-hold)/length}*(PTS-STARTPTS)'
 if middleHold:
  vf+=f',split[a][b];[a]trim=duration=0.4,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={middleHold}[a1];[b]trim=start=0.4,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={hold}[b1];[a1][b1]concat=n=2:v=1:a=0'
 elif hold:vf+=f',tpad=stop_mode=clone:stop_duration={hold}'
 subprocess.run(['ffmpeg','-v','error','-y','-ss',str(start),'-t',str(length),'-i',str(src),'-vf',vf,'-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(dst)],check=True)
 items.append({'asset':str(dst.relative_to(P)),'source':str(src),'sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'sourceStart':start,'sourceDuration':length,'cropXYWH':box,'finalFrameHold':hold,'middleHold':middleHold,'outputDuration':outlen or length+hold+middleHold,'operation':'Native excerpt; declared crop/hold/playback only'})
s13=R/'recordings/s13';s12=Path('/Users/vasu/Desktop/lift-ops/proofs/s12/owner-gemma-final')
still(s13/'final-scorecard.png','guard-scorecard.png',(40,90,1240,715))
still(s13/'final-scorecard.png','guard-banner.png',(50, 295, 780, 348))
still(s13/'final-scorecard.png','guard-label-count.png',(50, 457, 355, 714))
still(s13/'final-scorecard.png','guard-completion.png',(545, 457, 610, 714))
still(s13/'final-scorecard.png','guard-interval.png',(650, 457, 810, 714))
still(s13/'final-scorecard.png','guard-decision.png',(1120, 457, 1230, 714))
still(s13/'final-native-override.png','guard-override.png',(495,345,1255,700))
still(s12/'owner-report.png','persona-result.png',(120,445,1080,890))
still(s12/'owner-report.png','persona-headline.png',(145,582,1135,628))
clip(s13/'guardrail-flow.mp4','guard-wrong.mp4',11.25,2,(20,430,700,68))
clip(s13/'guardrail-flow.mp4','guard-approve.mp4',17.9,2.1,(20,730,700,65),.9)
clip(s13/'native-routing.mp4','guard-route.mp4',12.2,3.4,(650,200,600,440),2.6,middleHold=1)
clip(s13/'native-routing.mp4','guard-route-banner.mp4',12.2,3.4,(0,105,900,35),2.6,middleHold=1)
for persona in ['blind','keyboard','tremor','low-vision','cognitive']:
 f=s12/f'panel-before-{persona}.webm';dur=float(json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-of','json',str(f)]))['format']['duration']);n=min(2.5,dur);clip(f,f'persona-{persona}.mp4',max(0,dur-n),n,(0,0,1024,768),max(0,2.5-n))
(P/'evidence/v2-crops.json').write_text(json.dumps(items,indent=2)+'\n')
(P/'evidence/persona-summary.json').write_text(json.dumps({k:{'headline':v['headline'],'completed':v['completed'],'failed':v['failed'],'unmeasured':v['unmeasured'],'task':'Open cart and reach checkout','results':[{'persona':r['persona'],'completion':r['completion'],'exploration':r['exploration'],'planner':r['planner']} for r in v['results']]} for k,v in json.loads((s12/'summary.json').read_text()).items() if k in ['before','after']},indent=2)+'\n')
print('Prepared',len(items),'native v2 assets')
