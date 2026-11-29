// Shows actual API readback logs beside the native screenshot evidence; no credentials.
import {chromium} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const root='/Users/vasu/Desktop/lift-ops/proofs/s18';
const files={'/cloud.json':`${root}/cloud-final/flow.jsonl`,'/experiment.json':`${root}/real/native.json`};
const server=createServer(async(req,res)=>{
 const file=files[req.url];if(!file){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});res.end(await readFile(file));
});await new Promise(r=>server.listen(4462,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1100}});
 await page.goto('http://127.0.0.1:4462/cloud.json');await page.screenshot({path:`${root}/cloud-readback.png`,fullPage:true});
 await page.goto('http://127.0.0.1:4462/experiment.json');await page.screenshot({path:`${root}/real/native-readback.png`,fullPage:true});
}finally{await browser?.close();await new Promise(r=>server.close(r))}
