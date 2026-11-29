from pathlib import Path
import json,subprocess,struct,hashlib,sys
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');R=P.parent/'recordings/launch';items=[]
for name in ['A','t1','t2','t3','t4']:
 stem='lift-launch-A' if name=='A' else name
 for review in [False,True]:
  f=(R/f'{stem}-review.mp4') if review else (O/f'{stem}.mp4');x=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(f)]));v=next(s for s in x['streams'] if s['codec_type']=='video');a=next(s for s in x['streams'] if s['codec_type']=='audio');dur=float(x['format']['duration'])
  atoms=[]
  with f.open('rb') as b:
   while True:
    start=b.tell();h=b.read(8)
    if len(h)<8:break
    size,typ=struct.unpack('>I4s',h)
    if size==1:size=struct.unpack('>Q',b.read(8))[0]
    if size<8:break
    atoms.append((typ.decode('ascii','replace'),start));b.seek(start+size)
  positions=dict(atoms);fast=positions.get('moov',10**12)<positions.get('mdat',0)
  assert v['codec_name']=='h264' and v['profile']=='High' and v['pix_fmt']=='yuv420p' and v['width']==1920 and v['height']==1080 and v['r_frame_rate']=='30/1',(f,v)
  assert a['codec_name']=='aac' and fast,(f,a,atoms)
  assert dur<180 if name=='A' else 45<=dur<=75,(f,dur)
  assert f.stat().st_size <=(25 if review else 200)*1024**2
  for suffix in ['.vtt','-transcript.txt']:assert (O/f'{stem}{suffix}').exists()
  scan=O/'scans'/('review-'+name if review else name)/'scan.json';sc=json.loads(scan.read_text());sha=hashlib.sha256(f.read_bytes()).hexdigest();assert sc['passed'] and sc['sha256']==sha,(f,'scan mismatch')
  items.append({'name':stem,'review':review,'file':f.name,'duration':dur,'bytes':f.stat().st_size,'sha256':sha,'video':'H264 High/yuv420p/1920×1080/30fps','audio':'AAC; master320k, review copies stream-copy same audio','faststart':fast,'ocrSampledFrames':sc['sampledFrames'],'privacy':{'stringsFlagCategories':sc['stringsFlagCategories'],'privateExactValuesChecked':sc['privateExactValuesChecked'],'reviewedBinaryStringCoincidences':sc.get('reviewedBinaryStringCoincidences',[])}})
audio=[]
for n in ['A','t1','t2','t3','t4']:
 data=json.loads((O/('master-audio.json' if n=='A' else n+'-audio.json')).read_text());assert abs(data['integratedLUFS']+14)<=.5 and data['truePeakDBTP']<=-1;audio.append(data)
report={'files':items,'loudness':audio,'renderThreads':4,'renderWorkers':1,'narrator':'none; MixA','captionScope':'Diegetic speech burned in and VTT; full audio-described transcript','sourceNumericValidation':json.loads((O/'checkpoints/07-review/review.json').read_text())['numericShot'],'flashMaxPerSecond':max([json.loads((O/'checkpoints/07-review/review.json').read_text())['flashCheck']['maxLargeTransitionsInOneSecond']]+[json.loads((O/f'checkpoints/{n}-review/review.json').read_text())['flashEngineeringMaxLargeTransitionsPerSecond'] for n in ['t1','t2','t3','t4']]),'scope':'No compliance or real-user conversion evidence. SIMULATED experiments and live shop.'}
gates=json.loads((P/'evidence/source-gates.json').read_text());assert len(gates)==5 and all(g['ok'] and g['lintErrors']==0 for g in gates)
caption_checks=json.loads((P/'evidence/caption-validation.json').read_text());assert len(caption_checks)==5 and all(c['timingsInRange'] for c in caption_checks)
asr=json.loads((P/'evidence/asr-diegetic.json').read_text());assert asr['exactWordOrderMatched'] and asr['sourceVideoSHA256']==next(f['sha256'] for f in items if f['name']=='lift-launch-A' and not f['review'])
report.update({'sourceGates':[{'composition':g['composition'],'ok':g['ok'],'lintErrors':g['lintErrors'],'lintWarnings':g['lintWarnings']} for g in gates],'captions':caption_checks,'asr':asr,'paletteContrast':json.loads((P/'evidence/palette-contrast.json').read_text())})
(R/'validation.json').write_text(json.dumps(report,indent=2)+'\n');(O/'validation.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'encodes':len(items),'ocrFrames':sum(x['ocrSampledFrames'] for x in items),'allPassed':True}))
