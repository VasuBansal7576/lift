from pathlib import Path
import subprocess,csv,io,json,re
P=Path(__file__).resolve().parent;R=P.parent
src=Path('/Users/vasu/Desktop/lift-ops/launch/approve-original.png')
r=subprocess.run(['tesseract',str(src),'stdout','--psm','6','tsv'],capture_output=True,text=True,check=True,env=__import__('os').environ|{'OMP_THREAD_LIMIT':'1'})
rows=list(csv.DictReader(io.StringIO(r.stdout),delimiter='\t'));lines={}
for q in rows:
 if not q['text'].strip():continue
 k=(q['block_num'],q['par_num'],q['line_num']);lines.setdefault(k,[]).append(q)
found=[]
for line in lines.values():
 text=' '.join(q['text'] for q in line)
 if 'APPROVE' in text and '1739' in text:
  box=[min(int(q['left']) for q in line),min(int(q['top']) for q in line),max(int(q['left'])+int(q['width']) for q in line),max(int(q['top'])+int(q['height']) for q in line)]
  found.append({'text':text,'box':box})
entered=next(x for x in found if re.match(r'^APPROVE\s+1739\s*$',x['text']))
prompt=next(x for x in found if x['text'].startswith('Type APPROVE'))
x=max(0,min(prompt['box'][0],entered['box'][0])-12);y=max(0,prompt['box'][1]-12);right=max(prompt['box'][2],entered['box'][2])+12;bottom=entered['box'][3]+12
w=((right-x)+1)//2*2;h=((bottom-y)+1)//2*2
subprocess.run(['ffmpeg','-v','error','-y','-ss','11','-i',str(R/'recordings/s3/approve.mp4'),'-t','6','-vf',f'crop={w}:{h}:{x}:{y},fps=30','-an','-c:v','libx264','-preset','fast','-crf','17','-threads','2',str(P/'assets/footage/approve-glyphs.mp4')],check=True)
proof={'source':'recordings/s3/approve.mp4','start':11,'duration':6,'referenceFrame':19,'ocrPrompt':prompt,'ocrEntered':entered,'crop':[x,y,w,h],'scope':'Unmodified actual pixels; two whole lines. Highlight tied to entered glyph bounds.'};(P/'evidence/approve-glyphs.json').write_text(json.dumps(proof,indent=2)+'\n');print(json.dumps(proof))
