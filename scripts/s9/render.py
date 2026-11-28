#!/usr/bin/env python3
"""Real-footage detail edit: source-timed crops, highlights, gentle zoom, local voice.
Requires Pillow, macOS say, ffmpeg/ffprobe. No browser, model or network calls.
"""
import argparse, hashlib, json, math, os, pathlib, re, shutil, subprocess
from PIL import Image, ImageDraw, ImageFont, ImageOps
P=argparse.ArgumentParser();P.add_argument('--out',required=True);P.add_argument('--prepare-only',action='store_true');P.add_argument('--scene');args=P.parse_args()
root=pathlib.Path(__file__).resolve().parents[2];out=pathlib.Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
story=json.loads((root/'scripts/s9/story.json').read_text());
FONT='/System/Library/Fonts/Supplemental/Arial.ttf';BOLD='/System/Library/Fonts/Supplemental/Arial Bold.ttf';W,H,Y,CH=1920,1080,100,830
font=lambda n,b=False:ImageFont.truetype(BOLD if b else FONT,n)
def run(cmd):
 r=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 if r.returncode:raise RuntimeError(r.stderr.decode(errors='replace'))
 return r.stdout
def duration(p):return float(run(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(p)]))
def stamp(t):
 ms=round(t*1000);return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02}.{ms%1000:03}'
def wrap(text,n,width,b=False):
 result=[];line=''
 for word in text.split():
  trial=(line+' '+word).strip()
  if font(n,b).getlength(trial)>width and line:result.append(line);line=word
  else:line=trial
 if line:result.append(line)
 return result

def center(draw,text,y,n,b=False,color='white'):
 draw.text(((W-font(n,b).getlength(text))/2,y),text,font=font(n,b),fill=color)
def outline(im,box):
 d=ImageDraw.Draw(im);x,y,w,h=box
 x=max(5,x);y=max(5,y);w=min(w,im.width-x-5);h=min(h,im.height-y-5)
 d.rectangle((x,y,x+w,y+h),outline='black',width=12);d.rectangle((x+4,y+4,x+w-4,y+h-4),outline='#ffcf33',width=5)
def source_frame(shot,d,j):
 source=root/shot['source'];path=d/f'source-{j}.png'
 if not path.exists():
  if source.suffix.lower() in ['.png','.jpg']:shutil.copyfile(source,path)
  else:run(['ffmpeg','-v','error','-threads','1','-ss',str(shot.get('at',0)),'-i',str(source),'-frames:v','1',str(path)])
 return Image.open(path).convert('RGB')
def detail(im,roi,size):
 x,y,w,*extra=roi;h=extra[0] if extra else w*size[1]/size[0]
 assert w<=im.width and h<=im.height,(im.size,roi)
 x=max(0,min(x,im.width-w));y=max(0,min(y,im.height-h))
 return im.crop((round(x),round(y),round(x+w),round(y+h))).resize(size,Image.Resampling.LANCZOS),[x,y,w,h]
def shot_image(shot,d,j):
 im=source_frame(shot,d,j);canvas=Image.new('RGB',(W,CH),'#111827');geometry=[]
 if 'tiles' in shot:
  for tile in shot['tiles']:
   x,y,w,h=tile['dest'];part,crop=detail(im,tile['roi'],(w,h));canvas.paste(part,(x,y));geometry.append({'sourceRoi':crop,'destination':[x,y,w,h]})
   if tile.get('focus'):
    fx,fy,fw,fh=tile['focus'];outline(canvas,(x+fx*w,y+fy*h,fw*w,fh*h))
 else:
  canvas,crop=detail(im,shot['roi'],(W,CH));geometry.append({'sourceRoi':crop,'destination':[0,0,W,CH]})
  if shot.get('focus'):
   x,y,w,h=shot['focus'];outline(canvas,(x*W,y*CH,w*W,h*CH))
 shot['actualGeometry']=geometry;shot['sourceSha256']=hashlib.sha256((root/shot['source']).read_bytes()).hexdigest();shot['footageAreaFraction']=sum(g['destination'][2]*g['destination'][3] for g in geometry)/(W*H)
 return canvas

def special(s,d):
 kind=s['kind'];im=Image.new('RGB',(W,CH),'#000000');dr=ImageDraw.Draw(im)
 if kind=='title':
  center(dr,'Lift',170,170,True);center(dr,s['promise'],400,58)
 elif kind=='end':
  center(dr,'Lift',100,108,True)
  for i,line in enumerate(s['lines']):center(dr,line,300+i*125,58 if i==0 else 50,i==0)
 elif kind=='summary':
  for i,line in enumerate(s['lines']):center(dr,line,95+i*155,68 if i else 80,i==0)
 elif kind=='caption-probes':
  before=Image.new('RGB',(W,CH),'#000000');b=ImageDraw.Draw(before)
  b.text((130,70),'BEFORE · saved accessibility-tree excerpt',font=font(48,True),fill='white')
  for i in range(3):b.text((160,205+i*155),'image:',font=font(100,True),fill='white')
  b.text((650,340),'No accessible name',font=font(62,True),fill='#ffcf33');outline(before,(130,180,430,490))
  before.save(d/'special-before.png')
  samples=json.loads((root/'docs/evidence/s2/local-vision/samples.json').read_text())['samples']
  chosen=[samples[i] for i in [0,1,6]]
  dr.text((80,20),'AFTER · proposed captions from saved real probes',font=font(42,True),fill='white')
  for i,v in enumerate(chosen):
   img=Image.open(root/'docs/evidence/s2/local-vision'/v['image']).convert('RGB');part=ImageOps.contain(img,(450,210),Image.Resampling.LANCZOS);top=105+i*235;im.paste(part,(80+(450-part.width)//2,top+(210-part.height)//2))
   lines=wrap(v['caption'],52,1230,True)
   for j,line in enumerate(lines):dr.text((590,top+35+j*65),line,font=font(52,True),fill='white')
   outline(im,(560,top+8,1280,200))
  s['probeEvidence']={'beforeTree':'recordings/s9/assets/w3c-before-tree.txt','beforeLines':'258–260: three image roles with empty names','captionData':'docs/evidence/s2/local-vision/samples.json','imageHashes':[{**v,'imageSha256':hashlib.sha256((root/'docs/evidence/s2/local-vision'/v['image']).read_bytes()).hexdigest()} for v in chosen],'scope':'Quality probes, not applied existing alts; not actual screen-reader audio'}
 return im

def eased_zoom():
 # Cubic-bezier(0.77, 0, 0.175, 1), settle at one second; then hold for reading.
 values=[]
 for n in range(31):
  x=n/30;lo=0.;hi=1.
  for _ in range(35):
   u=(lo+hi)/2;bx=3*(1-u)**2*u*.77+3*(1-u)*u*u*.175+u**3
   if bx<x:lo=u
   else:hi=u
  u=(lo+hi)/2;y=3*(1-u)*u*u+u**3;values.append(1.025-.025*y)
 expr='1.0'
 for i in range(30,-1,-1):expr=f'if(lte(on,{i}),{values[i]:.7f},{expr})'
 return expr
Z=eased_zoom();records=[]
for s in story['scenes']:
 if args.scene and s['id']!=args.scene:continue
 d=out/s['id'];d.mkdir(exist_ok=True);audio=d/'voice.aiff';recipe=hashlib.sha256(json.dumps({'scene':s,'voice':story['voice'],'rate':story['wordsPerMinute'],'renderer':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()},sort_keys=True).encode()).hexdigest();cache=d/'recipe.sha256'
 if cache.exists() and cache.read_text()!=recipe:
  for p in d.iterdir():
   if p.is_file():p.unlink()
 cache.write_text(recipe)
 if not audio.exists():
  (d/'voice.txt').write_text(s['text']);run(['say','-v',story['voice'],'-r',str(story['wordsPerMinute']),'-f',str(d/'voice.txt'),'-o',str(audio)])
 voice=duration(audio);length=math.ceil(max(s['min'],voice+.7)*30)/30
 if s['id']=='title':length=3
 chunks=[]
 for phrase in re.split(r'(?<=[.!?])\s+',s['text']):
  words=phrase.split()
  while len(words)>17:chunks.append(' '.join(words[:16]));words=words[16:]
  if words:chunks.append(' '.join(words))
 total=sum(len(c.split()) for c in chunks);cues=[];at=0;overlay=[]
 for i,c in enumerate(chunks):
  end=voice if i==len(chunks)-1 else at+voice*len(c.split())/total
  im=Image.new('RGBA',(W,H),(0,0,0,0));dr=ImageDraw.Draw(im)
  dr.rectangle((0,0,W,Y),fill='#000000');dr.rectangle((0,Y+CH,W,H),fill='#000000')
  if s.get('kind') not in ['title','end']:
   n=40
   while font(n,True).getlength(s['title'])>1780:n-=1
   dr.text((60,8),s['title'],font=font(n,True),fill='white')
   note=wrap(s['note'],25,1780)
   assert len(note)<=2,(s['id'],note)
   for k,line in enumerate(note):dr.text((60,55+k*27),line,font=font(25),fill='white')
  lines=wrap(c,43,1710);assert len(lines)<=2,(s['id'],c)
  if s.get('kind')!='title':
   for j,line in enumerate(lines):center(dr,line,946+j*53,43)
  p=d/f'cue-{i}.png';im.save(p);overlay.append(f"file '{p}'\nduration {(length if i==len(chunks)-1 else end)-at:.6f}\n");cues.append({'start':at,'end':min(end,length),'text':c});at=end
 overlay.append(f"file '{p}'\n");(d/'overlay.txt').write_text(''.join(overlay))
 shots=s.get('shots')
 if shots:
  weights=sum(x.get('weight',1) for x in shots);segments=[];spent=0
  for j,shot in enumerate(shots):
   seconds=(length-spent) if j==len(shots)-1 else round(length*shot.get('weight',1)/weights*30)/30;spent+=seconds
   assert seconds>=4,(s['id'],seconds,'detail shorter than 4s; needs 3s still after move')
   image=shot_image(shot,d,j);image.save(d/f'view-{j}.png');segments.append({'image':str(d/f'view-{j}.png'),'duration':seconds,'shot':shot})
 else:
  image=special(s,d);image.save(d/'view-0.png')
  if s.get('kind')=='caption-probes':segments=[{'image':str(d/'special-before.png'),'duration':s['beforeHold']},{'image':str(d/'view-0.png'),'duration':length-s['beforeHold']}]
  else:segments=[{'image':str(d/'view-0.png'),'duration':length}]
 # Full-size proof preview per detail, including current caption/disclosure.
 for j,seg in enumerate(segments):
  base=Image.new('RGBA',(W,H),'black');base.paste(Image.open(seg['image']),(0,Y));base.alpha_composite(Image.open(d/'cue-0.png'));base.convert('RGB').save(d/f'preview-{j}.jpg')
 rec={**s,'duration':length,'voiceDuration':voice,'cues':cues,'segments':segments,'zoom':{'curve':[.77,0,.175,1],'durationSeconds':1,'scale':[1.025,1],'holdStartsAtSeconds':1,'purpose':'Explanation; bring the relevant real detail into focus, then hold still.'}};records.append(rec);print(s['id'],length,flush=True)
 if args.prepare_only:continue
 target=d/'scene.mp4'
 if target.exists():continue
 if os.getloadavg()[0]>8:raise SystemExit('Load exceeds8; rerun to resume cached scenes.')
 for j,seg in enumerate(segments):
  sp=d/f'shot-{j}.mp4'
  if sp.exists():continue
  filt=f"zoompan=z='{Z}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1920x830:fps=30,pad=1920:1080:0:100:black,setsar=1,format=yuv420p"
  # Editorial cards stay still. Camera movement is confined to real detail shots.
  if s.get('kind') in ['title','end','summary','caption-probes']:filt='pad=1920:1080:0:100:black,setsar=1,format=yuv420p'
  run(['ffmpeg','-v','error','-y','-threads','1','-loop','1','-framerate','30','-i',seg['image'],'-vf',filt,'-t',str(seg['duration']),'-c:v','libx264','-threads','2','-preset','veryfast','-crf','20','-an',str(sp)])
 listing=d/'shots.txt';listing.write_text(''.join(f"file '{d/f'shot-{j}.mp4'}'\n" for j in range(len(segments))));content=d/'content.mp4';run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy',str(content)])
 run(['ffmpeg','-v','error','-y','-threads','1','-i',str(content),'-i',str(audio),'-f','concat','-safe','0','-i',str(d/'overlay.txt'),'-filter_complex_threads','1','-filter_complex','[2:v]fps=30,format=rgba[o];[0:v][o]overlay=0:0:format=auto,format=yuv420p[v]','-map','[v]','-map','1:a','-af','apad','-t',str(length),'-c:v','libx264','-threads','2','-preset','veryfast','-crf','21','-c:a','aac','-b:a','128k','-ar','48000','-movflags','+faststart',str(target)])
(out/'manifest.json').write_text(json.dumps({'sourceCommit':run(['git','-C',str(root),'rev-parse','HEAD']).decode().strip(),'revision':2,'story':records,'tracks':story['tracks'],'presentation':'Actual recorded frame details held for readability; source crops are not fabricated UI. Source-time mappings retained.'},indent=2,ensure_ascii=False)+'\n')
if args.prepare_only or args.scene:raise SystemExit()
byid={r['id']:r for r in records}
for name,ids in {'lift-explainer':[r['id'] for r in records if not r.get('trackOnly')],**story['tracks']}.items():
 selected=[byid[i] for i in ids];total=sum(r['duration'] for r in selected);assert total<= (239.9 if name=='lift-explainer' else 89.9),(name,total)
 listing=out/f'{name}.concat';listing.write_text(''.join(f"file '{out/r['id']/'scene.mp4'}'\n" for r in selected));run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy','-movflags','+faststart',str(out/f'{name}.mp4')])
 at=0;vtt='WEBVTT\n\n';transcript=[];chapters=[]
 for r in selected:
  chapters.append({'id':r['id'],'start':at,'end':at+r['duration'],'shots':r.get('shots',[]),'kind':r.get('kind','real-detail'),'heldRecordedFrames':True,'zoom':r['zoom']})
  transcript.append(f'[{stamp(at)}] {r["title"]}\n{r["text"]}\nVisual disclosure: {r["note"]}\n')
  if r.get('probeEvidence'):transcript.append('On-screen proposed captions: '+'; '.join(x['caption'] for x in r['probeEvidence']['imageHashes'])+'\n')
  for c in r['cues']:vtt+=f'{stamp(at+c["start"])} --> {stamp(at+c["end"])}\n{c["text"]}\n\n'
  at+=r['duration']
 (out/f'{name}.vtt').write_text(vtt.rstrip()+'\n');(out/f'{name}-transcript.txt').write_text('\n'.join(line.rstrip() for line in '\n'.join(transcript).splitlines())+'\n');(out/f'{name}-chapters.json').write_text(json.dumps(chapters,indent=2,ensure_ascii=False)+'\n');print(name,total,flush=True)
