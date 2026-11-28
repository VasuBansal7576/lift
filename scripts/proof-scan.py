#!/usr/bin/env python3
"""OCR sampled video frames plus scene changes, with optional exhaustive mode.
Outputs only frame/timestamp on a match. Never prints the matching secret.
"""
import os
os.environ.setdefault("OMP_THREAD_LIMIT","1")
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile

parser=argparse.ArgumentParser()
parser.add_argument('clip')
parser.add_argument('--report',required=True)
parser.add_argument('--workers',type=int,choices=[1,2],default=2)
parser.add_argument('--every-frame',action='store_true')
args=parser.parse_args()
if os.getloadavg()[0] > 8:
 print(json.dumps({'ok':False,'reason':'machine load exceeds 8; wait before starting OCR'}))
 raise SystemExit(75)
os.nice(max(0,15-os.nice(0)))
clip=Path(args.clip).resolve()
probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=nb_read_frames,nb_frames,r_frame_rate,duration','-of','json',str(clip)]))['streams'][0]
num,den=map(float,probe['r_frame_rate'].split('/'))
fps=num/den
patterns=re.compile(r'\bser\s*\.\s*[A-Za-z0-9]|api[-\s]?key|\btoken\b|gmail|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}',re.I)
secrets=[]
central=Path.home()/'.config/lift/lift.env'
if central.exists():
 for line in central.read_text().splitlines():
  if '=' not in line or line.startswith('#'):continue
  key,value=line.split('=',1)
  if re.search(r'SERVER_KEY|ADMIN_API_TOKEN|PASSWORD|SECRET',key) and len(value.strip())>=4:secrets.append(value.strip().strip('\"\''))
with tempfile.TemporaryDirectory(prefix='lift-proof-ocr-') as tmp:
 filter_expr='showinfo' if args.every_frame else "select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.5)+gt(scene,0.12)',showinfo"
 decode=subprocess.run(['ffmpeg','-v','info','-threads','1','-i',str(clip),'-vf',filter_expr,'-fps_mode','vfr',str(Path(tmp)/'%07d.png')],check=True,capture_output=True,text=True)
 timestamps=[float(t) for t in re.findall(r'pts_time:([0-9.]+)',decode.stderr)]
 frames=sorted(Path(tmp).glob('*.png'))
 unique={}
 frame_hashes=[]
 for path in frames:
  digest=hashlib.sha256(path.read_bytes()).hexdigest();frame_hashes.append(digest);unique.setdefault(digest,path)
 def ocr(item):
  digest,path=item
  text=subprocess.check_output(['tesseract',str(path),'stdout','--psm','11'],stderr=subprocess.DEVNULL,text=True)
  return digest,text
 with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool: texts=dict(pool.map(ocr,unique.items()))
 hits=[]
 for frame,digest in enumerate(frame_hashes):
  text=texts[digest]
  if patterns.search(text) or any(value in text for value in secrets):hits.append({'sample_index':frame,'seconds':timestamps[frame] if frame<len(timestamps) else None})
 freeze=subprocess.run(['ffmpeg','-hide_banner','-threads','1','-i',str(clip),'-vf','freezedetect=n=0.001:d=6','-an','-f','null','-'],capture_output=True,text=True,check=True)
 freezes=[line for line in freeze.stderr.splitlines() if 'freeze_' in line]
 binary=subprocess.check_output(['strings',str(clip)],text=True,errors='replace')
 strings_hit=bool(patterns.search(binary))
 report={'clip':str(clip),'sha256':hashlib.sha256(clip.read_bytes()).hexdigest(),'md5':hashlib.md5(clip.read_bytes()).hexdigest(),'duration':probe.get('duration'),'coverage':'every-frame' if args.every_frame else '2fps-plus-scene-changes','sampled_frames':len(frames),'expected_frames':probe.get('nb_read_frames',probe.get('nb_frames')),'unique_pngs_ocr':len(unique),'all_frames_covered':args.every_frame and len(frames)==int(probe.get('nb_read_frames',probe.get('nb_frames',0))),'ocr_hits':hits,'strings_hit':strings_hit,'freezes':freezes}
 report['ok']=not hits and not strings_hit and not freezes and (report['all_frames_covered'] if args.every_frame else len(frames)>0)
 Path(args.report).write_text(json.dumps(report,indent=2)+'\n')
 print(json.dumps(report))
 raise SystemExit(0 if report['ok'] else 1)
