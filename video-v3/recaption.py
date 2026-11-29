"""Use independent ASR times with verified script spelling and punctuation."""
from pathlib import Path
import re,json
P=Path(__file__).resolve().parent
rows=json.loads((P/'evidence/asr-source.json').read_text());plan=json.loads((P/'timeline.json').read_text());old=json.loads((P/'captions.json').read_text())
def canon(s):
 s=re.sub(r'[^a-z0-9]','',s.lower());return {'lyft':'lift','ten':'10','sixteen':'16'}.get(s,s)
new=[];ranges=[]
for row in rows:
 display=row['reference'].split();units=[];i=0
 while i<len(display):
  if i+1<len(display) and canon(display[i])=='eight' and canon(display[i+1])=='hundred':units.append(('800',display[i]+' '+display[i+1]));i+=2
  else:units.append((canon(display[i]),display[i]));i+=1
 words=row['words'];assert [u[0] for u in units]==[canon(w['text']) for w in words],row['id']
 for i in range(0,len(words),6):
  g=words[i:i+6];text=' '.join(u[1] for u in units[i:i+6]);new.append(dict(start=round(g[0]['start'],3),end=round(max(g[-1]['end'],g[0]['start']+.2),3),text=text))
 ranges.append((words[0]['start']-.01,words[-1]['end']+.01))
# Keep the untouched tree-speech entries, which are outside every narrator recording.
for c in old:
 if not any(a<=c['start']<=b for a,b in ranges):new.append(c)
new.sort(key=lambda c:c['start']);(P/'captions.json').write_text(json.dumps(new,indent=2)+'\n')
def stamp(t):
 ms=round(t*1000);return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02}.{ms%1000:03}'
(P/'lift-launch-v3.vtt').write_text('WEBVTT\n\n'+'\n\n'.join(f'{i+1}\n{stamp(c["start"])} --> {stamp(c["end"])}\n{c["text"]}' for i,c in enumerate(new))+'\n')
print(len(new),'caption groups verified against independently transcribed words')
