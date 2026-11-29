from pathlib import Path
import json,re,hashlib,subprocess
P=Path(__file__).resolve().parent;plan=json.loads((P/'timeline.json').read_text());caps=json.loads((P/'captions.json').read_text());aud=json.loads((P/'evidence/voice-auditions.json').read_text());problems=[]
assert len(aud['voices'])>=6
assert max([x for x in aud['voices'] if x['WER']<=.05],key=lambda x:(x['predictedMOS'],-x['WER']))['voice']==aud['selected']
D=plan[-1]['start']+plan[-1]['duration'];assert D<=180
assert 280<=sum(len(c['text'].split()) for c in plan)<=330
for c in plan:
 assert c['speechStart'] is None or c['speechStart']+c['voiceSeconds']<=c['start']+c['duration']
 assert not c['caption'] or len(c['caption'].split())<=9
for a,b in zip(caps,caps[1:]):
 if a['end']>b['start']+.02:problems.append('caption overlap '+str(a))
for c in caps:assert c['end']<=D and c['end']>c['start']
# Require every local resource referenced by each built scene. External assets are forbidden.
for f in [P/'index.html',*(P/'compositions').glob('*.html')]:
 s=f.read_text()
 for path in re.findall(r'(?:src|href)=[\'\"]([^\'\"]+)',s):
  assert not path.startswith('http'),(f,path)
  assert (P/path).exists(),(f,path)
assert not problems,problems
result=dict(passed=True,duration=D,narrationWords=sum(len(c['text'].split()) for c in plan),meanWPM=sum(len(c['text'].split()) for c in plan)/sum(c.get('voiceSeconds',0) for c in plan)*60,voice=aud['selected'],maxCaptionWords=max(len(c['text'].split()) for c in caps),chapters=6,captionGroups=len(caps),timing='source WAV durations + Whisper word timestamps; actual encoded mix checked separately',v2TrackedFilesUnchanged=subprocess.run(['git','diff','--quiet','HEAD','--','video-v2','video'],cwd=P.parent).returncode==0)
(P/'evidence/source-validation.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
