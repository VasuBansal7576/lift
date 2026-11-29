import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {ocr} from '../../panel/observe.ts';
const root='/Users/vasu/Desktop/lift-ops/proofs/s18/perception';await mkdir(root,{recursive:true});
const browser=await chromium.launch();
try {
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 await page.setContent('<!doctype html><html><style>body{font:18px system-ui;margin:20px;color:#111;background:white}p{margin-bottom:120px}a{color:#003c89}</style><main><p>Welcome to our resource library. Browse the available files and release information.</p><a href="/downloads/">Downloads</a></main></html>');
 for(const filter of ['root','body','none']){
  await page.evaluate(filter=>{document.documentElement.style.zoom='4';document.documentElement.style.filter=filter==='root'?'blur(0.5px)':'';document.body.style.filter=filter==='body'?'blur(0.5px)':'';window.scrollTo(0,2000)},filter);
  await page.waitForTimeout(200);
  const png=await page.screenshot({path:`${root}/${filter}.png`});
  const geometry=await page.evaluate(()=>({scrollY,scrollHeight:document.documentElement.scrollHeight,bodyHeight:document.body.scrollHeight,link:document.querySelector('a')!.getBoundingClientRect().toJSON()}));
  console.log(JSON.stringify({filter,geometry,words:ocr(png).map(w=>({text:w.text,y:w.y}))}));
 }
}finally{await browser.close()}
