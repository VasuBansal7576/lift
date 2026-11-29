#!/usr/bin/env python3
"""AUTHORIZED LOCAL RECORDING ONLY: type into a real PTY; never bypass the normal gate."""
import argparse,json,os,pty,select,subprocess,time
from pathlib import Path
parser=argparse.ArgumentParser();parser.add_argument('--proposal',required=True);parser.add_argument('--log',required=True);parser.add_argument('--out',required=True);args=parser.parse_args()
p=json.loads(Path(args.proposal).read_text())
assert p['label']=='SIMULATED' and p['snapshot']['scope']['flag']=='checkout_redesign_s13'
assert p['snapshot']['scope']['baseUrl'].startswith('http://127.0.0.1:8000/')
assert p['action']['kind']=='segment' and p['action']['need']=='keyboard'
path=Path(args.log);path.parent.mkdir(parents=True,exist_ok=True)
with path.open('w',buffering=1) as log:
 os.chmod(path,0o600)
 log.write('SIMULATED local demonstration\napproval typed by recording harness, standing in for the site owner\n\n')
 for phrase in ['APPROVE wrong-id','APPROVE '+p['id']]:
  master,slave=pty.openpty()
  command=['node','--import','tsx','guardrail/cli.ts','--selfhost','--apply',str(Path(args.proposal).resolve()),'--approve',p['id'],'--out',str(Path(args.out).resolve())]
  log.write('$ npm run guardrail -- --selfhost --apply proposal-'+p['id']+'.json --approve '+p['id']+'\n')
  child=subprocess.Popen(command,stdin=slave,stdout=slave,stderr=slave,start_new_session=True);os.close(slave)
  started=time.time();sent=False;buffer=''
  try:
   while time.time()-started<80:
    if select.select([master],[],[],.15)[0]:
     try:data=os.read(master,65536)
     except OSError:break
     if not data:break
     text=data.decode(errors='replace');log.write(text);buffer+=text
     if not sent and ('Type APPROVE '+p['id']+':') in buffer:
      time.sleep(3);os.write(master,(phrase+'\n').encode());sent=True
    if child.poll() is not None:
     try:
      while select.select([master],[],[],.05)[0]:log.write(os.read(master,65536).decode(errors='replace'))
     except OSError:pass
     break
   code=child.wait(timeout=10);log.write('\n[process exited '+str(code)+']\n\n')
   assert sent,'TTY prompt was not reached'
   assert (code!=0 if phrase.endswith('wrong-id') else code==0),'Unexpected gate outcome'
   time.sleep(4)
  finally:
   if child.poll() is None:child.terminate()
   os.close(master)
