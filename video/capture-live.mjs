import { chromium } from 'playwright';import fs from 'node:fs/promises';import path from 'node:path';
const P=path.dirname(new URL(import.meta.url).pathname),out=path.join(P,'assets/raw/live-demo');await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});let ctx;
try{
 ctx=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:2,recordVideo:{dir:out,size:{width:1920,height:1080}}});const page=await ctx.newPage(),video=page.video(),network=[];const t=performance.now(),events=[];
 page.on('response',r=>{if(new URL(r.url()).host.includes('flagsmith'))network.push({host:new URL(r.url()).host,status:r.status()});});
 const response=await page.goto('https://vasubansal7576.github.io/lift/demo/',{waitUntil:'networkidle'});await page.getByRole('button',{name:'Start live demo'}).click();await page.waitForTimeout(1300);
 await page.getByRole('button',{name:'Lift off',exact:true}).click();
 const shop=page.frames().find(f=>f!==page.mainFrame());if(!shop)throw Error('Shop frame missing');const email=shop.locator('input[type=email]');await email.scrollIntoViewIfNeeded();await page.evaluate(()=>window.scrollBy(0,650));await page.waitForTimeout(600);
 events.push({event:'Unrepaired checkout',at:(performance.now()-t)/1000,box:await email.boundingBox()});
 await page.getByRole('button',{name:'Lift on',exact:true}).click();await page.getByText('10 repairs live · served by Flagsmith',{exact:true}).waitFor();await page.getByLabel('X-ray: show what changed').check();await page.waitForTimeout(600);await email.scrollIntoViewIfNeeded();
 events.push({event:'Lift on; X-ray names visible',at:(performance.now()-t)/1000,box:await email.boundingBox()});
 await page.screenshot({path:path.join(out,'xray.png')});await page.waitForTimeout(6000);
 const xray=await shop.locator('body').innerText();const proof={url:page.url(),httpStatus:response.status(),viewport:{width:1920,height:1080,dpr:2},events,network,statusText:await page.getByText('10 repairs live · served by Flagsmith',{exact:true}).innerText(),xrayText:xray,simulated:true,noPurchaseOrFormSubmission:true,sourceVideo:path.basename(await video.path())};
 await fs.writeFile(path.join(P,'evidence/live-demo.json'),JSON.stringify(proof,null,2));await ctx.close();ctx=null;await fs.copyFile(await video.path(),path.join(out,'continuous.webm'));console.log(JSON.stringify({events,status:proof.statusText,network,frames:page.frames().length}));
}finally{if(ctx)await ctx.close();await browser.close();}
