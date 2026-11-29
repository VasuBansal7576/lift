// Build-time real Chromium AX trees, axe gate, and local speech synthesis. No LLM.
import {chromium} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {serve} from './server.mjs';
const dest='dist/pages/demo/audio';await mkdir(dest,{recursive:true});
const server=await serve(4441);let browser;
try {
 browser=await chromium.launch();const context=await browser.newContext();const page=await context.newPage();
 await page.route('https://**/*',r=>r.abort());
 await page.goto('http://127.0.0.1:4441/demo/shop/');
 await page.waitForFunction(()=>window.LiftDemoShop);
 const before=await page.locator('body').ariaSnapshot();
 const beforeAxe=await new AxeBuilder({page}).analyze();
 await page.evaluate(()=>window.LiftDemoShop.apply(true));
 const after=await page.locator('body').ariaSnapshot();
 const afterAxe=await new AxeBuilder({page}).analyze();
 const annotatedElements=await page.evaluate(()=>window.LiftDemoShop.xray(true));
 const xrayTree=await page.locator('body').ariaSnapshot();
 const xrayAxe=await new AxeBuilder({page}).analyze();
 if(xrayTree!==after || xrayAxe.violations.length)throw new Error('X-ray changed the tree or introduced axe violations');
 await writeFile(`${dest}/after-xray.txt`,xrayTree+'\n');
 if(afterAxe.violations.length) throw new Error('Treatment axe gate failed: '+JSON.stringify(afterAxe.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));
 for(const [name,tree] of [['before',before],['after',after]]) {
  await writeFile(`${dest}/${name}.txt`,tree+'\n');
  execFileSync('espeak-ng',['-s','165','-f',`${dest}/${name}.txt`,'-w',`${dest}/${name}.wav`]);
 }
 const sha=b=>createHash('sha256').update(b).digest('hex');
 const evidence={label:'SIMULATED fixture; Chromium tree narration, not a screen-reader recording',generatedAt:new Date().toISOString(),before:{axeViolations:beforeAxe.violations.length,rules:beforeAxe.violations.map(v=>v.id),treeSha256:sha(before)},after:{axeViolations:afterAxe.violations.length,treeSha256:sha(after)},sourceSha256:sha(Buffer.concat(await Promise.all(['sites/checkout/index.html','sites/checkout/app.js','sites/checkout/styles.css','runtime/checkout-treatment.json','runtime/runtime.js','demo/live/shop.js','scripts/live/build.mjs'].map(p=>readFile(p))))),xray:{annotatedElements,treeUnchanged:xrayTree===after,axeViolations:xrayAxe.violations.length},tts:'espeak-ng 165 words/minute'};
 await writeFile(`${dest}/evidence.json`,JSON.stringify(evidence,null,2)+'\n');
 if(process.argv.includes('--write')) await cp(dest,'demo/live/audio',{recursive:true});
 console.log(JSON.stringify(evidence,null,2));
} finally {await browser?.close();await new Promise(r=>server.close(r));}
