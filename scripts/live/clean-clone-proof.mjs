import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {chromium} from '@playwright/test';
const out='/Users/vasu/Desktop/lift-ops/proofs/s14';await mkdir(out,{recursive:true});
const temp=await mkdtemp(join(tmpdir(),'lift-s14-clean-')),clone=join(temp,'repo'),home=join(temp,'home');await mkdir(home);
let child,browser;let log='';
try {
 execFileSync('git',['clone','--quiet','--no-hardlinks','--branch','lift/s14-live-demo',resolve('.'),clone]);
 const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:clone,encoding:'utf8'}).trim();
 const env={...process.env,HOME:home,LIFT_DEMO_PORT:'4442'};
 for(const k of Object.keys(env))if(/FLAGSMITH|TOKEN|API_KEY/.test(k))delete env[k];
 child=spawn('npm',['run','demo'],{cwd:clone,env,detached:true,stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
 for(let n=0;n<120;n++){if(log.includes('Lift demo:'))break;if(child.exitCode!==null)throw new Error('Launcher failed');await new Promise(r=>setTimeout(r,500));}
 if(!log.includes('Lift demo:'))throw new Error('Launcher timed out');
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:1000}});const page=await context.newPage();let remoteRequests=0;
 page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:4442/'))remoteRequests++;});
 await page.goto('http://127.0.0.1:4442/demo/');await page.getByRole('button',{name:'Start live demo',exact:true}).click();await page.waitForFunction(()=>document.getElementById('returned').textContent.includes('control'));
 await page.getByRole('button',{name:'Lift on',exact:true}).click();await page.waitForFunction(()=>document.getElementById('variant').textContent==='treatment');
 const provider=await page.locator('#provider').innerText();if(!provider.includes('OFFLINE')||remoteRequests)throw new Error('Offline provider was not isolated');
 await page.screenshot({path:`${out}/08-fresh-clone-offline.png`,fullPage:true});
 await writeFile(`${out}/clean-clone.json`,JSON.stringify({at:new Date().toISOString(),sourceCommit:commit,command:'npm run demo',dependenciesAbsentInitially:true,keysAbsent:true,emptyHome:true,provider,remoteRequests,variant:await page.locator('#variant').innerText(),result:'PASS'},null,2));
 await writeFile(`${out}/clean-clone.log`,log.replaceAll(temp,'<temporary-clean-clone>'));
 console.log('Clean clone: npm run demo, no dependencies, no keys, offline treatment PASS');
} finally {await browser?.close();if(child){try {process.kill(-child.pid,'SIGTERM');} catch {}await new Promise(r=>{if(child.exitCode!==null)r();else child.once('exit',r);});}await rm(temp,{recursive:true,force:true});}
