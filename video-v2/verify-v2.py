from pathlib import Path
import json,subprocess,hashlib,struct,re
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');R=P.parent/'recordings/launch'
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
items=[]
for name in ['A','t1','t2']:
 stem='lift-launch-v2' if name=='A' else name+'-v2'
 for review in [False,True]:
  f=R/(stem+'-review.mp4') if review else O/(stem+'.mp4');m=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(f)]));v=next(s for s in m['streams'] if s['codec_type']=='video');a=next(s for s in m['streams'] if s['codec_type']=='audio');duration=float(m['format']['duration']);atoms={}
  with f.open('rb') as h:
   while True:
    start=h.tell();b=h.read(8)
    if len(b)<8:break
    size,kind=struct.unpack('>I4s',b)
    if size==1:size=struct.unpack('>Q',h.read(8))[0]
    if size<8:break
    atoms[kind]=start;h.seek(start+size)
  assert v['codec_name']=='h264' and v['profile']=='High' and v['pix_fmt']=='yuv420p' and v['width']==1920 and v['height']==1080 and v['r_frame_rate']=='30/1'
  assert a['codec_name']=='aac' and atoms[b'moov']<atoms[b'mdat']
  assert 178.9<=duration<180 if name=='A' else 45<=duration<=75
  assert f.stat().st_size<(25 if review else 200)*1024**2
  sc=json.loads((O/'v2-scans'/('review-'+name if review else name)/'scan.json').read_text());assert sc['passed'] and sc['sha256']==sha(f)
  items.append({'name':name,'file':f.name,'review':review,'sha256':sha(f),'bytes':f.stat().st_size,'duration':duration,'video':'H264 High/yuv420p/1920×1080/30fps','audio':'AAC;320k target;review stream-copy','faststart':True,'ocrSampledFrames':sc['sampledFrames'],'privacy':{k:sc[k] for k in ['stringsFlagCategories','privateExactValuesChecked','flaggedFrames','reviewedBinaryStringCoincidences']}})
audio=[]
for name in ['A','t1','t2']:
 x=json.loads((O/('v2-master-audio.json' if name=='A' else 'v2-'+name+'-audio.json')).read_text());assert abs(x['integratedLUFS']+14)<=.5 and x['truePeakDBTP']<=-1;audio.append(x)
asr=json.loads((O/'v2-asr.json').read_text());tokens=[w['text'].lower() for w in json.loads((P/'transcript.json').read_text())];words=' '.join(tokens).replace('checkbox','check box').split();assert words=='text box text box text box text box check box link link try it live link fiddle link'.split()
asr.update(transcriptPath='video-v2/transcript.json',sourceVideoSHA256=sha(O/'lift-launch-v2.mp4'),exactWordOrderMatched=True,asrTokens=len(tokens),normalizedWords=len(words),normalization='checkbox → check box only; remaining words exact and ordered',actualMixedAudioWindows=[[0,2.5],[60,64.4]],scope='Speech content checked in actual final mixed audio. Captions use source WAV placement, not ASR timestamps.');(P/'evidence/asr-diegetic.json').write_text(json.dumps(asr,indent=2)+'\n')
captions=[]
for x in json.loads((P/'evidence/caption-manifest.json').read_text()):
 f=O/(x['file']+'.vtt');s=f.read_text();assert s.startswith('WEBVTT\n');last=0
 def seconds(t):h,m,z=t.split(':');return int(h)*3600+int(m)*60+float(z)
 for a,b in re.findall(r'([0-9:.]+) --> ([0-9:.]+)',s):
  a,b=seconds(a),seconds(b);assert last<=a<b<=x['duration'];last=b
 assert (O/(x['file']+'-transcript.txt')).exists();captions.append(x|{'timingsInRange':True})
(P/'evidence/caption-validation.json').write_text(json.dumps(captions,indent=2)+'\n')
gates=[]
for name,f in [('A',O/'checkpoints/v2-final-raw.mp4.check.json')]+[(n,P/'.hyperframes/check-reports'/f'{n}-check.json') for n in ['t1','t2']]:
 x=json.loads(f.read_text());assert x['ok'];gates.append({'name':name,'ok':True,'lintErrors':x['lint']['errorCount'],'lintWarnings':x['lint']['warningCount'],'source':str(f)})
(P/'evidence/source-gates.json').write_text(json.dumps(gates,indent=2)+'\n')
visual=json.loads((O/'checkpoints/v2-final-review/review.json').read_text());assert all(n['heldStable'] for n in visual['numericShot']);flash=max([visual['flashCheck']['maxLargeTransitionsInOneSecond']]+[json.loads((O/f'checkpoints/v2-{n}-review/review.json').read_text())['flashEngineeringMaxLargeTransitionsPerSecond'] for n in ['t1','t2']]);assert flash<=3
preserved=json.loads((O/'v1-preserved.json').read_text());assert all(sha(O/f['file'])==f['sha256'] for f in preserved['files'])
report={'version':'v2','files':items,'loudness':audio,'captions':captions,'sourceGates':gates,'asr':asr,'numericShot':visual['numericShot'],'flashEngineeringMaxLargeTransitionsPerSecond':flash,'flashScope':'Engineering screen, not clinical certification','palette':json.loads((P/'evidence/palette-contrast.json').read_text()),'v1Preserved':True,'v1Validation':'recordings/launch/validation.json','scope':'SIMULATED Panel; no statistical Guardrail winner or real conversion claim. Workflow approval is a recording harness. S12 task=open cart→reach checkout.'}
for f in [O/'validation-v2.json',R/'validation-v2.json']:f.write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'encodes':len(items),'ocrFrames':sum(f['ocrSampledFrames'] for f in items),'allPassed':True,'v1Preserved':True}))
