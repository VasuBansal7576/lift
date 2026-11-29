from pathlib import Path
import json,hashlib,struct,sys,subprocess
P=Path(__file__).resolve().parent;O=Path('/Users/vasu/Desktop/lift-ops/launch');V=O/'v3';master=O/'lift-launch-v3.mp4';review=P.parent/'recordings/launch/lift-launch-v3-review.mp4'
def read(p):return json.loads(p.read_text())
qa=read(V/'final/qa.json');scan=read(V/'scan-master/scan.json');rscan=read(V/'scan-review/scan.json');asr=read(V/'asr-final.json');source=read(P/'evidence/source-validation.json');fhash=hashlib.sha256(master.read_bytes()).hexdigest()
assert qa['sha256']==scan['sha256']==asr['sha256']==fhash
editor=read(P/'evidence/editor-review.json');assert editor['pass2']['inspected'] and editor['pass2']['masterSHA256']==fhash and qa['contactSheetsInspected']
assert rscan['sha256']==hashlib.sha256(review.read_bytes()).hexdigest()
assert scan['passed'] and rscan['passed'];assert qa['flash']['passScreen'];assert asr['orthographicNormalizedWER']==0,asr
assert asr['diegetic']['compactRoleWER']==0,asr['diegetic']
assert qa['duration']<=180 and qa['bytes']<=200*1024**2 and review.stat().st_size<=25*1024**2
video=next(x for x in qa['streams'] if x['codec_type']=='video');audio=next(x for x in qa['streams'] if x['codec_type']=='audio')
assert (video['codec_name'],video['profile'],video['pix_fmt'],video['width'],video['height'],video['r_frame_rate'])==('h264','High','yuv420p',1920,1080,'30/1')
assert audio['codec_name']=='aac' and int(audio['bit_rate'])>=300000
atoms=[]
with master.open('rb') as f:
 pos=0
 while pos<master.stat().st_size:
  f.seek(pos);data=f.read(8);size,name=struct.unpack('>I4s',data)
  if size==1:size=struct.unpack('>Q',f.read(8))[0]
  if size==0:size=master.stat().st_size-pos
  atoms.append(name.decode('ascii'));pos+=size
assert atoms.index('moov')<atoms.index('mdat')
loud=read(V/'loudness.json');assert loud['sha256']==fhash
assert abs(loud['integratedLUFS']+14)<=.5 and loud['truePeakDBTP']<=-1
fallback=read(P/'evidence/fallback-identity.json');assert hashlib.sha256(Path(fallback['path']).read_bytes()).hexdigest()==fallback['sha256']
def audiohash(path):return hashlib.sha256(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-map','0:a:0','-c:a','copy','-f','adts','-'])).hexdigest()
assert audiohash(master)==audiohash(review)
result=dict(passed=True,master=dict(file=str(master),sha256=fhash,duration=qa['duration'],bytes=qa['bytes'],faststart=True),review=dict(file=str(review),sha256=hashlib.sha256(review.read_bytes()).hexdigest(),bytes=review.stat().st_size),source=source,loudness=loud,flash=qa['flash'],masterOCR=dict(samples=scan['sampledFrames'],sha256=scan['sha256'],passed=scan['passed'],exactPrivateValuesChecked=scan['privateExactValuesChecked'],reviewedBinaryStringCoincidences=scan['reviewedBinaryStringCoincidences']),reviewOCR=dict(samples=rscan['sampledFrames'],sha256=rscan['sha256'],passed=rscan['passed'],exactPrivateValuesChecked=rscan['privateExactValuesChecked'],reviewedBinaryStringCoincidences=rscan['reviewedBinaryStringCoincidences']),ASR=dict(rawWER=asr['weightedWER'],orthographicNormalizedWER=asr['orthographicNormalizedWER'],normalizations=asr['normalizations'],diegetic=asr['diegetic'],reviewAudioBitIdentical=True,sha256=asr['sha256']),v2FallbackUnchanged=True,limits=['Automatic MOS, not a human listening score.','Flash screen is engineering, not clinical certification.','No disabled-user study or real conversion evidence is claimed.'])
(P/'evidence/validation-v3.json').write_text(json.dumps(result,indent=2)+'\n');(P.parent/'recordings/launch/validation-v3.json').write_text(json.dumps(result,indent=2)+'\n');(V/'validation.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
