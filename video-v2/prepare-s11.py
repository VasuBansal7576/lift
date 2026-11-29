"""Derive only from real, continuous S11 captures. Run inside run-heavy.sh."""
from pathlib import Path
import subprocess,json,hashlib,shutil,sys
from PIL import Image,ImageDraw,ImageFont
P=Path(__file__).resolve().parent
S=Path('/Users/vasu/Desktop/lift-ops/proofs/s11/footage');E=P/'evidence/s11';E.mkdir(parents=True,exist_ok=True)
A=P/'assets/footage';U=P/'assets/audio'
def run(a):subprocess.run(['ffmpeg','-v','error','-y']+a,check=True)
records=[]
for name in ['README.md','www.flagsmith.com-timeline.json','www.sqlite.org-timeline.json','www.flagsmith.com-transcript.diff','www.sqlite.org-transcript.diff','www.flagsmith.com-before-listen.txt','www.flagsmith.com-after-listen.txt','www.sqlite.org-before-listen.txt','www.sqlite.org-after-listen.txt']:
 shutil.copy2(S/name,E/name)
for name in ['www.flagsmith.com-instant.webm','www.sqlite.org-instant.webm','www.sqlite.org-before-listen.wav','www.sqlite.org-after-listen.wav']:
 records.append({'file':name,'sha256':hashlib.sha256((S/name).read_bytes()).hexdigest()})
t=json.loads((E/'www.flagsmith.com-timeline.json').read_text());events={x['event']:x['atSeconds'] for x in t['events']}
entry=events['URL entry visible'];submit=events['Scan submitted'];ready=events['Full gate result and report ready'];elapsed=ready-submit
# Entry→report remains continuous, compressed uniformly. Last2s holds the report.
source_duration=ready-entry;ratio=8/source_duration
run(['-ss',str(entry),'-i',str(S/'www.flagsmith.com-instant.webm'),'-t',str(source_duration),'-vf',f'trim=duration={source_duration},crop=1100:250:410:510,setpts={ratio}*(PTS-STARTPTS),fps=30,tpad=stop_mode=clone:stop_duration=2','-t','10','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(A/'s11-speed.mp4')])
# Clock is an editorial strip, independently derived from continuous recorder timestamps.
font=ImageFont.truetype(str(P/'assets/fonts/SpaceGrotesk.ttf'),180)
proc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','820x240','-r','30','-i','-','-an','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(A/'s11-clock.mp4')],stdin=subprocess.PIPE)
values=[]
for n in range(300):
 at=n/30;original=min(ready,entry+at/ratio);v=max(0,min(elapsed,original-submit));label=f'{v:.1f}s'
 im=Image.new('RGB',(820,240),'#0A0A0F');d=ImageDraw.Draw(im);d.text((0,0),label,font=font,fill='#C8FF3D');proc.stdin.write(im.tobytes());values.append({'frame':n,'elapsedSeconds':v,'display':label})
proc.stdin.close()
if proc.wait():raise SystemExit('Clock encoder failed')
# Genuine player controls fill the evidence window; report audit clock stays out of this crop.
run(['-ss','19.3093','-i',str(S/'www.sqlite.org-instant.webm'),'-t','2','-vf','crop=1040:300:440:670,fps=30','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p',str(A/'s11-hear-before.mp4')])
run(['-ss','37.34381','-i',str(S/'www.sqlite.org-instant.webm'),'-t','4','-vf','crop=1040:300:440:670,fps=30','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p',str(A/'s11-hear-after.mp4')])
# Verbatim first two utterances, re-synthesized with the film's diegetic Alex voice.
for name in ['before','after']:
 full=(E/f'www.sqlite.org-{name}-listen.txt').read_text().strip();excerpt='; '.join(full.split('; ')[:2]);(E/f'speech-{name}-excerpt.txt').write_text(excerpt+'\n')
 tmp=U/f's11-{name}.aiff';subprocess.run(['say','-v','Alex','-r','300','-o',str(tmp),excerpt],check=True)
 run(['-i',str(tmp),'-ar','48000','-ac','2',str(U/f's11-{name}.wav')]);tmp.unlink()
(E/'clock-frames.json').write_text(json.dumps(values,indent=2)+'\n')
(E/'film-use.json').write_text(json.dumps({'sourceHashes':records,'continuousUiSeconds':elapsed,'display':'22.2s','sourceEntry':entry,'sourceSubmit':submit,'sourceReportReady':ready,'playbackRate':1/ratio,'filmSpeedDuration':10,'pictureCrop':[410,510,1100,250],'reportHold':2,'counts':{'before':32,'after':6,'kind':'axe node/rule findings on this page'},'name':'flagsmith api','nameQualification':'URL-inferred · owner reviews before rollout','speech':'Verbatim first two S11 SQLite utterances, synthesized Alex300wpm; not VoiceOver or a human tester. SQLite is declared public training material.'},indent=2)+'\n')
print('Prepared S11 source derivatives. Continuous UI time',elapsed)

run(['-ss','54','-i',str(S/'www.flagsmith.com-instant.webm'),'-frames:v','1','-vf','scale=960:540',str(E/'flagsmith-frame54.jpg')])
run(['-ss','54','-i',str(S/'www.flagsmith.com-instant.webm'),'-t','1.5','-vf','trim=duration=1.5,crop=1040:330:440:740,fps=30,tpad=stop_mode=clone:stop_duration=4.5','-t','6','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p',str(A/'s11-judges.mp4')])
