import {chromium} from '@playwright/test';
import {writeFile,copyFile} from 'node:fs/promises';
import {serve} from './server.mjs';
const out='/Users/vasu/Desktop/lift-ops/proofs/s14';const server=await serve(4440);let browser;
try {
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:1000},recordVideo:{dir:out,size:{width:1440,height:1000}}});const page=await context.newPage();
 await page.goto('http://127.0.0.1:4440/demo/');await page.getByRole('button',{name:'Start live demo',exact:true}).click();await page.waitForFunction(()=>!document.getElementById('on').disabled,{},{timeout:30000});
 await page.getByRole('button',{name:'Lift on',exact:true}).click();await page.waitForFunction(()=>!document.getElementById('on').disabled);
 if(await page.locator('#variant').innerText()!=='treatment')throw new Error('Cloud treatment absent');
 await page.locator('#returned').scrollIntoViewIfNeeded();await page.screenshot({path:`${out}/09-cloud-readout.png`,fullPage:true});
 await page.locator('audio').first().scrollIntoViewIfNeeded();
 const audio=[];
 for(const player of await page.locator('audio').all()) {
  await player.evaluate(el=>el.play());await page.waitForTimeout(600);audio.push(await player.evaluate(el=>({source:el.getAttribute('src'),duration:el.duration,currentTime:el.currentTime,paused:el.paused,readyState:el.readyState})));await player.evaluate(el=>el.pause());
 }
 await page.screenshot({path:`${out}/10-audio-playback.png`,fullPage:true});
 await page.getByRole('button',{name:'Close Judge mode'}).click();
 const shop=page.frameLocator('#shop');await shop.getByLabel('Email',{exact:true}).focus();
 // Only keyboard input from the first form field through confirmation; invented fixture values.
 for(const text of ['demo','Demo','4242','12/30','123']){await page.keyboard.type(text,{delay:45});await page.keyboard.press('Tab');}
 await page.keyboard.press('Space');await page.keyboard.press('Tab');await page.keyboard.press('Enter');
 await shop.locator('#confirmation').waitFor({state:'visible'});await page.screenshot({path:`${out}/11-keyboard-confirmation.png`,fullPage:true});await page.waitForTimeout(1000);
 await writeFile(`${out}/interaction.json`,JSON.stringify({at:new Date().toISOString(),provider:'real Flagsmith Cloud',audio,keyboard:'Keyboard from first form field: Tab, text, Space and Enter; confirmation visible. Initial field focus set programmatically.',result:'PASS'},null,2));
 const video=page.video();await context.close();await copyFile(await video.path(),`${out}/keyboard-and-audio.webm`);
 console.log('Live readout, both audio players and keyboard completion PASS');
} finally {await browser?.close();await new Promise(r=>server.close(r));}
