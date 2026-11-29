from pathlib import Path
import subprocess,json,sys,hashlib
src=Path(sys.argv[1]);dst=Path(sys.argv[2]);log=dst.with_suffix('.loudness.log')
a=subprocess.run(['ffmpeg','-v','info','-i',str(src),'-vn','-af','loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
x=json.loads(a.stderr[a.stderr.rfind('{'):a.stderr.rfind('}')+1]);af=f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={x['input_i']}:measured_TP={x['input_tp']}:measured_LRA={x['input_lra']}:measured_thresh={x['input_thresh']}:offset={x['target_offset']}:linear=true:print_format=json"
b=subprocess.run(['ffmpeg','-v','info','-y','-i',str(src),'-map','0:v:0','-map','0:a:0','-c:v','copy','-af',af,'-ar','48000','-c:a','aac','-b:a','320k','-movflags','+faststart',str(dst)],capture_output=True,text=True,check=True)
c=subprocess.run(['ffmpeg','-v','info','-i',str(dst),'-vn','-af','loudnorm=I=-14:TP=-1:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
y=json.loads(c.stderr[c.stderr.rfind('{'):c.stderr.rfind('}')+1]);log.write_text('SOURCE\n'+a.stderr+'\nMASTER\n'+b.stderr+'\nENCODED MEASUREMENT\n'+c.stderr)
print(json.dumps({'file':str(dst),'sha256':hashlib.sha256(dst.read_bytes()).hexdigest(),'integratedLUFS':float(y['input_i']),'truePeakDBTP':float(y['input_tp'])}))
if float(y['input_tp'])>-1 or abs(float(y['input_i'])+14)>.5:raise SystemExit('Encoded loudness outside delivery tolerance')
