import {chromium} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {serve} from '../live/server.mjs';
const out='/Users/vasu/Desktop/lift-ops/proofs/s18/real';await mkdir(out,{recursive:true});
const server=await serve(4461);let browser;
try {
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:900}});const page=await context.newPage();
 await page.route('https://**/*',r=>r.abort());
 await page.goto('http://127.0.0.1:4461/demo/shop/');await page.waitForFunction(()=>window.LiftDemoShop);
 await page.evaluate(()=>{window.LiftDemoShop.apply(true);window.LiftDemoShop.resetRealJourney()});
 const axe=await new AxeBuilder({page}).analyze();
 const sourceSha256=createHash('sha256').update(Buffer.concat(await Promise.all(['runtime/checkout-treatment.json','demo/live/shop.js','scripts/live/build.mjs'].map(p=>readFile(p))))).digest('hex');
 const evidence={checkedAt:new Date().toISOString(),axeViolations:axe.violations.length,rules:axe.violations.map(v=>v.id),sourceSha256,label:'Automated gate only; no real visitor events'};
 await writeFile(`${out}/gate.json`,JSON.stringify(evidence,null,2));await page.screenshot({path:`${out}/gated-checkout.png`});
 if(axe.violations.length)throw new Error('Real experiment treatment gate failed');
 await page.goto('http://127.0.0.1:4461/demo/');await page.locator('#real-title').evaluate(el=>el.scrollIntoView({block:'start'}));await page.screenshot({path:`${out}/consent-and-counts.png`});
 await page.locator('#real-inference').scrollIntoViewIfNeeded();await page.screenshot({path:`${out}/counts.png`});
 console.log(JSON.stringify(evidence));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
