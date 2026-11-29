import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const out = new URL('./evidence/',import.meta.url);
const browser = await chromium.launch({headless:true});
const report = {source:'sites/checkout/index.html and app.js',url:'http://127.0.0.1:4300/checkout/',scope:'Actual local demo, URL override (no Flagsmith). Diegetic synthesis of exact accessibility-tree role/name strings, not a recording of VoiceOver.',states:{}};
try {
 for (const state of ['control','treatment']) {
  const context = await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',recordVideo:{dir:new URL('./assets/raw/',import.meta.url).pathname,size:{width:1440,height:1000}}});
  const page=await context.newPage();
  await page.goto(report.url+'?lift_variant='+state);
  await page.waitForFunction(s=>document.body.dataset.variant===s,state);
  await page.locator('#cart-icon').click();
  await page.waitForTimeout(300);
  const ax=await page.locator('body').ariaSnapshot();
  const client=await context.newCDPSession(page);
  const tree=await client.send('Accessibility.getFullAXTree');
  const nodes=tree.nodes.filter(n=>!n.ignored && ['button','textbox','checkbox','link'].includes(n.role?.value)).map(n=>({role:n.role.value,name:n.name?.value||''}));
  const chosen=nodes.filter(n=>['button','textbox','checkbox'].includes(n.role));
  const speech=chosen.map(n=>n.name ? `${n.name}, ${n.role}.` : `${n.role}.`).join(' ');
  report.states[state]={nodes,spokenNodes:chosen,speech};
  await fs.writeFile(new URL(state+'-tree.txt',out),ax);
  await page.screenshot({path:new URL('./assets/stills/checkout-'+state+'.png',import.meta.url).pathname});
  await page.waitForTimeout(1800);
  const video=page.video();
  await context.close();
  await video.saveAs(new URL('./assets/footage/checkout-'+state+'.webm',import.meta.url).pathname);
 }
} finally {await browser.close();}
await fs.writeFile(new URL('accessibility-tree.json',out),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
