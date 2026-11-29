from pathlib import Path
import subprocess,json,sys,math,io,csv,os,shutil
import numpy as np
from PIL import Image,ImageDraw
P=Path(__file__).resolve().parent
video=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
plan=json.loads((P/'timeline.json').read_text());duration=max(x['start']+x['duration'] for x in plan)
meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(video)]));(out/'metadata.json').write_text(json.dumps(meta,indent=2)+'\n')
frames=out/'frames';frames.mkdir(exist_ok=True)
subprocess.run(['ffmpeg','-v','error','-y','-threads','2','-i',str(video),'-vf',"select='not(mod(n,30))',scale=480:270",'-threads','2','-fps_mode','vfr',str(frames/'second-%04d.jpg')],check=True)
images=sorted(frames.glob('second-*.jpg'))
def sheets(items,prefix,cols=4,rows=5):
 paths=[]
 for off in range(0,len(items),cols*rows):
  chunk=items[off:off+cols*rows];sheet=Image.new('RGB',(cols*480,math.ceil(len(chunk)/cols)*296),'#202025');draw=ImageDraw.Draw(sheet)
  for j,(path,label) in enumerate(chunk):
   image=Image.open(path).convert('RGB');image.thumbnail((480,270));x=j%cols*480;y=j//cols*296;sheet.paste(image,(x,y));draw.text((x+12,y+274),label,fill='white')
  dest=out/f'{prefix}-{off//(cols*rows)+1:02d}.jpg';sheet.save(dest,quality=92);paths.append(str(dest))
 return paths
contacts=sheets([(p,f'{i:03d}s') for i,p in enumerate(images)],'contact-1fps')
# Every main cut, plus the two internal L3 cuts and the six roadmap cuts.
cuts=sorted(set([x['start'] for x in plan[1:]]+[next(x['start'] for x in plan if x['id']=='calm')+t for t in [3,6.5]]+[next(x['start'] for x in plan if x['id']=='next')+t for t in [2,4,6,8,10]]))
cuts=sorted(set(cuts+[next(c['start'] for c in plan if c['id']==id)+offset for id,offset in [('repair',2),('cloud',5.5),('owner',1.8)] if any(c['id']==id for c in plan)]))
cutitems=[]
for n,t in enumerate(cuts):
 for k,delta in enumerate([-.2,0,.2]):
  a=max(0,t+delta);dest=frames/f'cut-{n:02d}-{k}.jpg'
  subprocess.run(['ffmpeg','-v','error','-y','-ss',str(a),'-i',str(video),'-frames:v','1','-vf','scale=480:270',str(dest)],check=True)
  cutitems.append((dest,f'cut {n+1}: {a:.2f}s'))
seams=sheets(cutitems,'scene-changes')
# Verify the complete decoded numeric shot frame by frame, not just a sampled contact sheet.
web=next(x for x in plan if x['id']=='web');st=web['start'];seconds=web['duration'];stats=[]
for name,crop,size,stable_start in [('95.9','1120:330:80:100',(560,165),.85),('56.1','470:190:96:660',(235,95),2.3)]:
 w,h=size
 raw=subprocess.check_output(['ffmpeg','-v','error','-ss',str(st),'-i',str(video),'-t',str(seconds),'-vf',f'crop={crop},scale={w}:{h},format=gray','-f','rawvideo','-pix_fmt','gray','-'])
 arr=np.frombuffer(raw,np.uint8).reshape(-1,h,w);ref=arr[min(round(3.5*30),len(arr)-1)].astype(np.float32)
 rows=[]
 for i,f in enumerate(arr):rows.append({'frame':i,'time':st+i/30,'meanAbsolutePixelDeltaFromHeldValue':float(np.mean(np.abs(f.astype(np.float32)-ref)))/255})
 stable=[x for x in rows if st+stable_start<=x['time']<st+seconds-.3];max_delta=max(x['meanAbsolutePixelDeltaFromHeldValue'] for x in stable)
 preview=Image.new('RGB',(1500,math.ceil(len(arr)/10)*72),'#202025');draw=ImageDraw.Draw(preview)
 for i,f in enumerate(arr):
  im=Image.fromarray(f).convert('RGB');im.thumbnail((146,50));xx=i%10*150;yy=i//10*72;preview.paste(im,(xx,yy));draw.text((xx+5,yy+53),f'{st+i/30:.2f}s',fill='white')
 preview.save(out/f'number-{name}-every-frame.jpg',quality=95)
 refpath=out/f'number-{name}-reference.png';Image.fromarray(arr[min(round(3.5*30),len(arr)-1)]).save(refpath)
 ocr=subprocess.check_output(['tesseract',str(refpath),'stdout','--psm','7','-c','tessedit_char_whitelist=0123456789.%'],stderr=subprocess.DEVNULL,env=os.environ|{'OMP_THREAD_LIMIT':'1'}).decode().strip()
 (out/f'number-{name}-frames.json').write_text(json.dumps(rows,indent=2)+'\n');stats.append({'value':name,'decodedFrames':len(arr),'referenceOCR':ocr,'stableFrames':len(stable),'maxHeldPixelDelta':max_delta,'heldStable':max_delta<.018})
# Native-resolution citation crop and measured glyph height.
citation=out/'citation-native.png';subprocess.run(['ffmpeg','-v','error','-y','-ss','12','-i',str(video),'-frames:v','1','-vf','crop=1800:150:60:850',str(citation)],check=True)
tsv=subprocess.check_output(['tesseract',str(citation),'stdout','--psm','6','tsv'],stderr=subprocess.DEVNULL,env=os.environ|{'OMP_THREAD_LIMIT':'1'}).decode()
rr=list(csv.DictReader(io.StringIO(tsv),delimiter='\t'));glyphs=[int(x['height']) for x in rr if x['text'].strip() and float(x['conf'])>30]
# Whole-file luminance sweep is an engineering flash check, not clinical certification.
raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(video),'-vf','scale=96:54,format=gray','-f','rawvideo','-pix_fmt','gray','-']);a=np.frombuffer(raw,np.uint8).reshape(-1,54,96).astype(np.int16)
frac=np.mean(np.abs(np.diff(a,axis=0))>=90,axis=(1,2));events=np.flatnonzero(frac>.25)/30;maximum=max([sum((events>=t)&(events<t+1)) for t in events] or [0])
report={'video':str(video),'duration':float(meta['format']['duration']),'contactSheets':contacts,'sceneChangeSheets':seams,'numericShot':stats,'citationGlyphHeightMedian':float(np.median(glyphs)) if glyphs else None,'citationWords':' '.join(x['text'] for x in rr if x['text'].strip()),'flashCheck':{'method':'Decoded96×54 luminance, per-frame delta≥90/255 over>25%of pixels','eventTimes':events.tolist(),'maxLargeTransitionsInOneSecond':int(maximum),'scope':'Engineering screen for authored/recorded flashes; not clinical certification.'}}
(out/'review.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k not in ['contactSheets','sceneChangeSheets','citationWords']}))
if not all(x['heldStable'] for x in stats):raise SystemExit('A held numeric value changed in the encode.')
