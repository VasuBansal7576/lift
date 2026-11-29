from pathlib import Path
from html.parser import HTMLParser
import json,re,html
P=Path(__file__).resolve().parent;OPS=Path('/Users/vasu/Desktop/lift-ops/launch');OPS.mkdir(exist_ok=True)

def stamp(t):
 ms=round(t*1000);return f'{ms//3600000:02d}:{ms//60000%60:02d}:{ms//1000%60:02d}.{ms%1000:03d}'
def clean(txt):return html.unescape(re.sub('<[^>]+>',' ',txt)).strip()
class CopyParser(HTMLParser):
 def __init__(self):super().__init__();self.skip=0;self.parts=[]
 def handle_starttag(self,tag,attrs):
  if tag in ['style','script']:self.skip+=1
 def handle_endtag(self,tag):
  if tag in ['style','script']:self.skip=max(0,self.skip-1)
 def handle_data(self,data):
  if not self.skip and data.strip():self.parts.append(data.strip())
def all_copy(text):
 parser=CopyParser();parser.feed(text);return ' / '.join(parser.parts)

def deliver(name,plan):
 dur=max(x['start']+x['duration'] for x in plan);cues=[]
 voice=json.loads((P/'evidence/speech-timing.json').read_text())
 before=next(v for v in voice if v['name']=='before');cues.append((.2,before['end'],before['text']))
 cues.append((3.475,5,'[A low electronic pulse begins.]'))
 # Editorial copy is included in the text alternative; speech remains verbatim.
 lines=[]
 for c in plan:
  text=(P/'compositions'/f'{c["id"]}.html').read_text();title=re.findall(r'<h[12][^>]*>(.*?)</h[12]>',text,re.S)
  copy=all_copy(text)
  # Deliberately write the source-backed scene descriptions as audio description.
  line=f"{stamp(c['start'])}–{stamp(c['start']+c['duration'])}  {c['description']}"
  if copy:line+=' On screen: '+copy
  lines.append(line)
  if c['id']=='repair':
   for after in voice:
    if after['name']=='before':continue
    a=c['start']+(after['start']-next(x['start'] for x in json.loads((P/'timeline.json').read_text()) if x['id']=='repair'));cues.append((a,a+(after['end']-after['start']),after['text']))
  if c['id'] in ['reveal','end']:
   cues.append((c['start']+.5,min(c['start']+3,c['start']+c['duration']),'[Electronic music '+('opens up.' if c['id']=='reveal' else 'resolves.')+']'))
  if c['id']=='honest':cues.append((c['start'],c['start']+c['duration'],'On screen: Traffic here is simulated. Real users and paid disabled testers are next.'))
 cues.sort();vtt='WEBVTT\n\n'
 for i,(a,b,text) in enumerate(cues,1):vtt+=f'{i}\n{stamp(a)} --> {stamp(b)}\n{text}\n\n'
 stem='lift-launch-v2' if name=='A' else name+'-v2'
 (OPS/f'{stem}.vtt').write_text(vtt.rstrip()+'\n')
 transcript='Lift — '+stem+'\nAudio-described transcript\n\nNo narrator. Music, original synthesized SFX and exact accessibility-tree excerpts. The robotic excerpts are synthesized from a real local demo and the real SQLite tree; they are not recordings of a disabled user or VoiceOver. All shown experiment traffic and replayed need signals are SIMULATED.\n\n'
 transcript+='DIEGETIC SPEECH\n'
 for a,b,text in cues:
  if not text.startswith('[') and not text.startswith('On screen:'):transcript+=f'{stamp(a)}–{stamp(b)} {text}\n'
 transcript+='\nVISUAL DESCRIPTION\n'+'\n\n'.join(lines)+'\n\nMusic: “Digital Lemonade” — Kevin MacLeod (incompetech.com), CC BY4.0, edited.\n'
 (OPS/f'{stem}-transcript.txt').write_text(transcript)
 return {'file':stem,'duration':dur,'captionCues':len(cues),'scenes':len(plan)}
items=[deliver('A',json.loads((P/'timeline.json').read_text()))]
for n in ['t1','t2']:items.append(deliver(n,json.loads((P/'edits'/f'{n}.json').read_text())['clips']))
(P/'evidence/caption-manifest.json').write_text(json.dumps(items,indent=2)+'\n')
print(items)
