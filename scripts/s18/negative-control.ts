import {runPanel} from '../../panel/index.ts';
import {strict as assert} from 'node:assert';
const r=await runPanel({outputDir:process.argv[2]!,personas:['low-vision'],seed:12,config:{provider:'heuristic',maxSteps:40,maxTimeMs:30000,maxCandidatesPerState:12},task:{description:'Continue',success:{kind:'url',includes:'/done'}},pageFactory:async c=>{
 await c.route('http://contrast.invalid/**',route=>route.fulfill({contentType:'text/html',body:new URL(route.request().url()).pathname==='/done'?'<h1>Finished</h1>':'<!doctype html><html lang="en"><title>Contrast control</title><style>body{margin:20px;background:#fff}button{font:11px system-ui;background:#fff;color:#ddd;border:0;min-width:220px;min-height:72px}</style><button onclick="location.href=\'/done\'">Continue</button></html>'}));
 const p=await c.newPage();await p.goto('http://contrast.invalid/');return p;
}});
const result=r.before.results[0];console.log(JSON.stringify(result));assert.equal(result.completion,false);assert.equal(result.exploration?.status,'unreachable');
