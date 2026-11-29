import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {settings} from '../scripts/l3-v2-admin.mjs';
const P=new URL('./',import.meta.url),repo=new URL('../',import.meta.url).pathname;
const cfg=settings({selfhost:false});
if(!cfg.key || cfg.key.startsWith('ser.'))throw new Error('No usable public client configuration; no keys printed.');
const server=spawn(process.execPath,['--import','tsx','scripts/serve-l3.ts','--port','4300'],{cwd:repo,stdio:['ignore','ignore','pipe']});
let browser;
async function close(){if(browser)await browser.close().catch(()=>{});server.kill('SIGTERM');}
process.once('SIGTERM',async()=>{await close();process.exit(143)});
try{
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:4300/v2.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:720},recordVideo:{dir:new URL('assets/raw/',P).pathname,size:{width:1280,height:720}}});
 const epoch=Date.now(),page=await context.newPage();let realEvaluations=0;
 await page.route('http://127.0.0.1:4300/config.json',r=>r.fulfill({json:{flagsmithApiUrl:cfg.apiUrl,flagsmithEnvironmentKey:cfg.key,summaryUrl:'/__lift/l3-summary'}}));
 page.on('response',r=>{if(r.url().startsWith(cfg.apiUrl)&&r.url().includes('identities/'))realEvaluations++;});
 await page.goto('http://127.0.0.1:4300/v2.html');
 await page.waitForFunction(()=>window.LiftL3V2&&!window.LiftL3V2.snapshot().offline,{timeout:15000});
 await page.locator('.countdown').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await page.waitForTimeout(300);
 const box=await page.locator('.countdown').boundingBox();const cue=(Date.now()-epoch)/1000;
 const before=await page.locator('.countdown').innerText();
 await page.waitForTimeout(2000);
 await page.evaluate(()=>{let i=0;window.captureReplay=setInterval(()=>{window.LiftL3V2.ingest('scroll',{y:i*1800});if(++i>22)clearInterval(window.captureReplay)},300)});
 await page.waitForFunction(()=>window.LiftL3V2.snapshot().evaluatedStates?.time_pressure===true,{timeout:20000});
 const paused=await page.getByText(/^Timer display paused at/).innerText();
 const snapshot=await page.evaluate(()=>window.LiftL3V2.snapshot());
 await page.waitForTimeout(3500);
 const again=await page.getByText(/^Timer display paused at/).innerText();
 await page.evaluate(()=>clearInterval(window.captureReplay));
 const proof={scope:'SIMULATED raw rapid-scroll replay; genuine Cloud client evaluation; no Admin API writes',before,paused,afterHold:again,displayHeld:paused===again,timerHidden:await page.locator('.countdown').isHidden(),states:snapshot.states,evaluatedStates:snapshot.evaluatedStates,realEvaluations,preRoll:cue,crop:{x:Math.max(0,Math.floor(box.x-15)),y:Math.min(480,Math.max(0,Math.floor(box.y-40))),width:900,height:240},runtimeSha256:createHash('sha256').update(await fs.readFile(new URL('../runtime/l3-v2.js',import.meta.url))).digest('hex')};
 const video=page.video();await context.close();const raw=await video.path();
 const crop=proof.crop;const dest=new URL('assets/footage/timer-real.mp4',P).pathname;
 const child=spawn('ffmpeg',['-v','error','-y','-ss',String(cue),'-i',raw,'-vf',`crop=${crop.width}:${crop.height}:${crop.x}:${crop.y},fps=30`,'-an','-c:v','libx264','-preset','fast','-crf','17','-threads','2',dest],{stdio:'inherit'});
 await new Promise((ok,fail)=>child.on('exit',c=>c===0?ok():fail(new Error('encode'))));
 await fs.writeFile(new URL('evidence/timer-real.json',P),JSON.stringify(proof,null,2)+'\n');
 console.log(JSON.stringify({captured:true,before,paused,afterHold:again,displayHeld:proof.displayHeld,realEvaluations}));
}finally{await close();}
