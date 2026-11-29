// A reflowing page whose link is below noninteractive prose. No shop markup.
import { runPanel } from '../../panel/index.ts';
import { strict as assert } from 'node:assert';
const out = process.argv[2]!;
const report = await runPanel({
  outputDir: out, personas:['low-vision'], seed:12,
  config:{provider:'heuristic',maxSteps:16,maxTimeMs:30000,maxCandidatesPerState:8},
  task:{description:'Open Downloads',success:{kind:'url',includes:'/downloads/'}},
  pageFactory:async context => {
    await context.route('http://ordinary.invalid/**',route=>route.fulfill({contentType:'text/html',body:
      new URL(route.request().url()).pathname==='/downloads/' ? '<h1>Downloads</h1>' :
      '<!doctype html><html lang="en"><title>Resource library</title><style>body{font:18px system-ui;margin:20px;color:#111;background:white}p{margin-bottom:120px}a{color:#003c89}</style><main><p>Welcome to our resource library. Browse the available files and release information.</p><a href="/downloads/">Downloads</a></main></html>'}));
    const page=await context.newPage();await page.goto('http://ordinary.invalid/');return page;
  }
});
console.log(JSON.stringify(report.before.results[0]));
assert.equal(report.before.results[0].completion,true,'Low vision should find the ordinary text link below prose');
