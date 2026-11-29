// Scan only this proof bundle. OCR text stays in the private proof directory.
import {readdir,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {homedir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {config} from 'dotenv';
config({path:resolve(homedir(),'.config/lift/lift.env'),quiet:true});
const root=resolve('recordings/s18'), privateRoot='/Users/vasu/Desktop/lift-ops/proofs/s18';
const credentials=Object.entries(process.env).filter(([k,v])=>/TOKEN|SERVER_KEY|PASSWORD|SECRET|GEMINI_API_KEY|BOOTSTRAP_EMAIL/.test(k)&&v?.length>=8).map(([,v])=>v);
const findings=[],allowedEmails=new Set(['demo@example.invalid']);let images=0,frames=0,files=0,allowedEmailOccurrences=0,artifactReferences=0;
const textPattern=/\bser\.|Api-Key|AIza[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9_]{20,}/;
function inspect(text,file){
 if(textPattern.test(text)||credentials.some(value=>text.includes(value)))findings.push({file,kind:'credential-pattern-or-value'});
 for(const email of text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi)||[]){if(allowedEmails.has(email.toLowerCase()))allowedEmailOccurrences++;else if(/^page@[a-f0-9]{32}\.webm$/i.test(email))artifactReferences++;else findings.push({file,kind:'email-needs-review'})}
}
function ocr(file){
 const r=spawnSync('tesseract',[file,'stdout','--psm','11'],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,env:{...process.env,OMP_THREAD_LIMIT:'1',OMP_NUM_THREADS:'1'}});
 if(r.status!==0)throw new Error('OCR failed for '+file);images++;return r.stdout;
}
const ocrText=[];
for(const name of await readdir(root)){
 const file=join(root,name),bytes=await readFile(file);files++;
 if(credentials.some(value=>bytes.includes(Buffer.from(value))))findings.push({file:name,kind:'private-credential-bytes'});
 if(['.json','.jsonl','.txt','.md'].includes(extname(name)))inspect(bytes.toString('utf8'),name);
 if(extname(name)==='.png'){const text=ocr(file);ocrText.push({file:name,text});inspect(text,name)}
 if(extname(name)==='.webm'){
  const dir=join(privateRoot,'scan-frames',name);await mkdir(dir,{recursive:true});
  const r=spawnSync('ffmpeg',['-v','error','-threads','1','-filter_threads','1','-i',file,'-vf',"select='if(isnan(prev_selected_t),1,gte(t-prev_selected_t,0.5))+gt(scene,0.15)'",'-fps_mode','vfr','-threads','1',join(dir,'%05d.png')],{timeout:120000});
  if(r.status!==0)throw new Error('Frame extraction failed for '+name);
  for(const frame of (await readdir(dir)).sort()){const text=ocr(join(dir,frame));ocrText.push({file:name+'/'+frame,text});inspect(text,name+'/'+frame);frames++;}
  await rm(dir,{recursive:true,force:true});
 }
}
await writeFile(join(privateRoot,'ocr-private.json'),JSON.stringify(ocrText));
const report={scannedAt:new Date().toISOString(),files,imagesIncludingVideoFrames:images,videoFrames:frames,privateCredentialValuesChecked:credentials.length,videoSampling:'2 fps plus scene changes >0.15; one OCR process',allowedEmails:[...allowedEmails],allowedEmailOccurrences,artifactReferences,artifactReferencePattern:"page@<32 hex>.webm (Playwright video filename)",findings};
await writeFile(join(root,'secret-scan.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(findings.length)process.exitCode=1;
