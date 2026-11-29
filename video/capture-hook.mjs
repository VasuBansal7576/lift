import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
const repo=new URL('../',import.meta.url).pathname;
const out=new URL('./assets/raw/',import.meta.url).pathname;
await fs.mkdir(out,{recursive:true});
const server=spawn(process.execPath,['--import','tsx','scripts/serve-site.ts','--allow-mock','--port','4300'],{cwd:repo,stdio:['ignore','ignore','pipe']});
let browser;
const close=async()=>{if(browser)await browser.close().catch(()=>{});server.kill('SIGTERM');};
process.once('SIGTERM',async()=>{await close();process.exit(143)});
try{
 for(let i=0;i<80;i++){try{const r=await fetch('http://127.0.0.1:4300/checkout/');if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:720},reducedMotion:'reduce',recordVideo:{dir:out,size:{width:1280,height:720}}});
 const started=Date.now();const page=await context.newPage();
 await page.goto('http://127.0.0.1:4300/checkout/?lift_variant=control');
 await page.waitForFunction(()=>document.body.dataset.variant==='control');
 await page.locator('#cart-icon').click();
 await page.waitForTimeout(1800);
 const cue=(Date.now()-started)/1000;
 const events=[];const client=await context.newCDPSession(page);
 const ids=['email','card-name','card-number','card-cvc','terms'];
 for(let i=0;i<ids.length;i++){
  await page.waitForTimeout(i===0?200:450);
  await page.locator('#'+ids[i]).focus();
  const box=await page.locator('#'+ids[i]).boundingBox();
  const tree=await client.send('Accessibility.getFullAXTree');
  const dom=await client.send('DOM.getDocument');
  const node=await client.send('DOM.querySelector',{nodeId:dom.root.nodeId,selector:'#'+ids[i]});
  const partial=await client.send('Accessibility.getPartialAXTree',{nodeId:node.nodeId,fetchRelatives:false});
  const ax=partial.nodes.find(x=>!x.ignored);
  events.push({at:(Date.now()-started)/1000-cue,element:ids[i],box,role:ax?.role?.value,name:ax?.name?.value||''});
 }
 await page.waitForTimeout(3300);
 const video=page.video();await context.close();
 const path=await video.path();
 await fs.writeFile(new URL('./evidence/hook-focus.json',import.meta.url),JSON.stringify({source:'Actual local demo checkout, control URL override (no Flagsmith)',scope:'A focus demonstration over exact unnamed AX nodes, not a recording of VoiceOver; no page text was modified.',viewport:{width:1280,height:720},preRoll:cue,rawVideo:path,events},null,2)+'\n');
 const encode=spawn('ffmpeg',['-v','error','-y','-ss',String(cue),'-i',path,'-t','5','-an','-c:v','libx264','-crf','17','-preset','fast','-threads','2','-pix_fmt','yuv420p',new URL('./assets/footage/hook-real.mp4',import.meta.url).pathname],{stdio:'inherit'});
 await new Promise((resolve,reject)=>{encode.on('exit',c=>c===0?resolve():reject(new Error('encode '+c)))});
 console.log(JSON.stringify({captured:true,events:events.map(({at,role,name})=>({at,role,name}))}));
}finally{await close();}
