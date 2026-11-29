from pathlib import Path
import json,os,shutil,subprocess,sys
P=Path(__file__).resolve().parent
name=sys.argv[1];dest=P/'.hyperframes/track-checks'/name;dest.mkdir(parents=True,exist_ok=True)
for n in ['assets','compositions']:
 target=dest/n
 if target.is_symlink():target.unlink()
 shutil.copytree(P/n,target,dirs_exist_ok=True,ignore=shutil.ignore_patterns('raw','*unmastered.wav','mix-*.wav','district-four.mp3','*.aiff','__pycache__'))
text=(P/'edits'/f'{name}.html').read_text().replace('../assets/','assets/').replace('../compositions/','compositions/');(dest/'index.html').write_text(text)
plan=json.loads((P/'edits'/f'{name}.json').read_text());times=','.join(str(round(c['start']+d,2)) for c in plan['clips'] for d in [.8,c['duration']/2,c['duration']-.4])
cmd=['npx','--yes','hyperframes@0.9.106','check',str(dest),'--no-cache','--json','--at',times]
r=subprocess.run(cmd,capture_output=True,text=True);out=Path(os.environ.get('LIFT_LAUNCH_DIR',str(P/'.hyperframes/check-reports')));out.mkdir(parents=True,exist_ok=True)
(out/f'{name}-check.json').write_text(r.stdout);(out/f'{name}-check.stderr').write_text(r.stderr)
try:ok=json.loads(r.stdout)['ok']
except Exception:ok=False
print(name,'HyperFrames gate',ok)
if not ok:raise SystemExit(1)
