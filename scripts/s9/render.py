#!/usr/bin/env python3
"""Local ffmpeg assembly of existing real proof; no browser or network calls.
Requires ffmpeg, ffprobe, macOS say, Pillow. Outputs stay outside Git by default.
"""
import argparse, hashlib, json, math, os, pathlib, subprocess, textwrap
from PIL import Image, ImageDraw, ImageFont
P=argparse.ArgumentParser(); P.add_argument('--out',required=True); P.add_argument('--prepare-only',action='store_true'); args=P.parse_args()
root=pathlib.Path(__file__).resolve().parents[2]; out=pathlib.Path(args.out).resolve(); out.mkdir(parents=True,exist_ok=True)
story=json.loads((root/'scripts/s9/story.json').read_text()); font='/System/Library/Fonts/Supplemental/Arial.ttf'; bold='/System/Library/Fonts/Supplemental/Arial Bold.ttf'
def run(a): subprocess.run(a,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
def duration(p):return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(p)]))
def stamp(t):
 ms=round(t*1000); return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02}.{ms%1000:03}'
def wrap(s,size,width):
 f=ImageFont.truetype(font,size); words=s.split();lines=[];line=''
 for w in words:
  trial=(line+' '+w).strip()
  if f.getlength(trial)>width and line:lines.append(line);line=w
  else:line=trial
 if line:lines.append(line)
 return lines
records=[]
for s in story['scenes']:
 d=out/s['id'];d.mkdir(exist_ok=True);txt=d/'voice.txt';txt.write_text(s['text']);audio=d/'voice.aiff'
 if not audio.exists():run(['say','-v',story['voice'],'-r',str(story['wordsPerMinute']),'-f',str(txt),'-o',str(audio)])
 voice=duration(audio);length=math.ceil(max(s['min'],voice+0.7)*30)/30
 # Subtitle cues are short phrases, time-proportioned to the exact local narration.
 import re
 phrases=re.split(r'(?<=[.!?])\s+',s['text']);chunks=[]
 for phrase in phrases:
  words=phrase.split()
  while len(words)>17:
   split=next((i for i in range(12,min(18,len(words))) if words[i-1].endswith((',', ';', ':'))),16)
   chunks.append(' '.join(words[:split]));words=words[split:]
  if words:chunks.append(' '.join(words))
 total=sum(len(c.split()) for c in chunks);cues=[];at=0.0;overlay=[]
 for i,c in enumerate(chunks):
  end=voice if i==len(chunks)-1 else at+voice*len(c.split())/total
  im=Image.new('RGBA',(1920,1080),(0,0,0,0));draw=ImageDraw.Draw(im)
  draw.rectangle((0,0,1920,127),fill='#111827');draw.rectangle((0,920,1920,1080),fill='#000000')
  size=42
  while ImageFont.truetype(bold,size).getlength(s['title'])>1740:size-=1
  draw.text((70,18),s['title'],font=ImageFont.truetype(bold,size),fill='white')
  for j,line in enumerate(wrap(s['note'],27,1760)):draw.text((70,73+j*31),line,font=ImageFont.truetype(font,27),fill='#ffffff')
  lines=wrap(c,43,1660); assert len(lines)<=2,(s['id'],c)
  for j,line in enumerate(lines):draw.text(((1920-ImageFont.truetype(font,43).getlength(line))/2,939+j*54),line,font=ImageFont.truetype(font,43),fill='white')
  path=d/f'cue-{i:02}.png';im.save(path);overlay.append(f"file '{path}'\nduration {(length if i==len(chunks)-1 else end)-at:.6f}\n");cues.append({'start':at,'end':end,'text':c});at=end
 overlay.append(f"file '{path}'\n");(d/'overlay.txt').write_text(''.join(overlay))
 rec={**s,'duration':length,'voiceDuration':voice,'sourceSha256':hashlib.sha256((root/s['source']).read_bytes()).hexdigest(),'cues':cues};records.append(rec)
 (d/'subtitles.vtt').write_text('WEBVTT\n\n'+''.join(f'{stamp(c["start"])} --> {stamp(c["end"])}\n{c["text"]}\n\n' for c in cues))
 print(s['id'],round(length,2),flush=True)
 if args.prepare_only:continue
 target=d/'scene.mp4'
 if target.exists():continue
 if os.getloadavg()[0]>8:raise SystemExit('Load >8; rerun when quiet (completed scenes cached).')
 src=root/s['source'];still=src.suffix.lower() in ['.png','.jpg'];inputs=['-loop','1','-i',str(src)] if still else ['-ss',str(s.get('start',0)),'-t',str(s.get('span',length)),'-i',str(src)]
 filt=f"[0:v]setpts=(PTS-STARTPTS)/{s.get('speed',1)},fps=30,scale=1920:790:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:127+(790-ih)/2:color=black,setsar=1,tpad=stop_mode=clone:stop_duration={length}[v];[2:v]fps=30,format=rgba[o];[v][o]overlay=0:0:format=auto,format=yuv420p[out]"
 cmd=['ffmpeg','-v','error','-y','-threads','2',*inputs,'-i',str(audio),'-f','concat','-safe','0','-i',str(d/'overlay.txt'),'-filter_complex_threads','1','-filter_complex',filt,'-map','[out]','-map','1:a','-af','apad','-t',str(length),'-c:v','libx264','-threads','2','-preset','veryfast','-crf','22','-c:a','aac','-b:a','128k','-ar','48000','-movflags','+faststart',str(target)]
 try:run(cmd)
 except subprocess.CalledProcessError as e:print(e.stderr.decode());raise
(out/'manifest.json').write_text(json.dumps({'sourceCommit':subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip(),'story':records,'tracks':story['tracks']},indent=2)+'\n')
if args.prepare_only:raise SystemExit()
byid={r['id']:r for r in records}
for name,ids in {'lift-explainer':[r['id'] for r in records if not r.get('trackOnly')],**story['tracks']}.items():
 chosen=[byid[i] for i in ids];listing=out/f'{name}.concat';listing.write_text(''.join(f"file '{out/r['id']/'scene.mp4'}'\n" for r in chosen));run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy','-movflags','+faststart',str(out/f'{name}.mp4')])
 at=0;vtt='WEBVTT\n\n';transcript=[];chapters=[]
 for r in chosen:
  chapters.append({'id':r['id'],'start':at,'end':at+r['duration'],'source':r['source'],'sourceStart':r.get('start',0),'sourceSpan':r.get('span'),'playbackSpeed':r.get('speed',1),'heldFrame':r['duration']>r.get('span',r['duration']+1)/r.get('speed',1)})
  transcript.append(f"[{stamp(at)}] {r['title']}\n{r['text']}\nVisual disclosure: {r['note']}\n")
  for c in r['cues']:vtt+=f'{stamp(at+c["start"])} --> {stamp(at+c["end"])}\n{c["text"]}\n\n'
  at+=r['duration']
 (out/f'{name}.vtt').write_text(vtt.rstrip()+'\n');(out/f'{name}-transcript.txt').write_text('\n'.join(transcript));(out/f'{name}-chapters.json').write_text(json.dumps(chapters,indent=2)+'\n');print(name,at,flush=True)
