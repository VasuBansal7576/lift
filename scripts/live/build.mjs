import {cp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {config as dotenv} from 'dotenv';
import {homedir} from 'node:os';
const local=process.argv.includes('--local');
const root=resolve('dist/pages');
await rm(root,{recursive:true,force:true});
await cp('dashboard',root,{recursive:true});
const dest=resolve(root,'demo');await mkdir(dest,{recursive:true});
let config=JSON.parse(await readFile('demo/live/public-config.json','utf8'));
if(local) {
  // Local launch is offline unless the operator explicitly has cloud credentials.
  dotenv({path:resolve(homedir(),'.config/lift/lift.env'),quiet:true});
  const key=process.env.FLAGSMITH_ENVIRONMENT_KEY;
  config=key&&!key.startsWith('ser.') ? {...config,environmentKey:key} : {...config,provider:'offline',environmentKey:null};
}
if(!local && (config.provider!=='cloud'||!config.environmentKey||config.environmentKey.startsWith('ser.'))) throw new Error('Pages requires a public Cloud key');
await cp('demo/live/index.html',resolve(dest,'index.html'));
await cp('demo/live/judge.css',resolve(dest,'judge.css'));
await cp('demo/live/real-results.json',resolve(dest,'real-results.json'));
await mkdir(resolve(dest,'shop'),{recursive:true});
let html=await readFile('sites/checkout/index.html','utf8');
html=html.replace('DEMO STORE. EXPERIMENT TRAFFIC IS SIMULATED.','SIMULATED SHOP. OPTIONAL REAL VISITOR EXPERIMENT; NO PAYMENTS.').replace('class="sim-banner" role="note"','class="sim-banner" role="region" aria-label="SIMULATED demo store notice"').replace('<section id="checkout" class="checkout" hidden>','<section id="checkout" class="checkout">')
  .replace(/autocomplete="[^"]*"/g,'autocomplete="off"')
  .replace('Waiting for Flagsmith…','SIMULATED fixture · Use the Judge mode panel')
  .replace('src="./app.js"','src="./shop.js"');
await writeFile(resolve(dest,'shop/index.html'),html);
await cp('sites/checkout/styles.css',resolve(dest,'shop/styles.css'));
// Keep the original fixture handlers. Its Flagsmith bootstrap is replaced by the judge controller.
const app=(await readFile('sites/checkout/app.js','utf8')).replace('void main();','');
await build({stdin:{contents:app+'\nimport "../../demo/live/shop.js";',resolveDir:resolve('sites/checkout'),sourcefile:'fixture-with-judge.js'},bundle:true,format:'esm',minify:true,outfile:resolve(dest,'shop/shop.js')});
await build({entryPoints:['demo/live/judge.js'],bundle:true,format:'esm',minify:true,outfile:resolve(dest,'judge.js'),plugins:[{name:'public-config',setup(b){b.onLoad({filter:/public-config\.json$/},()=>({contents:JSON.stringify(config),loader:'json'}));}}],external:['./flagsmith.js']});
await build({stdin:{contents:'export {createFlagsmithInstance} from "@flagsmith/flagsmith";',resolveDir:resolve('.')},bundle:true,format:'esm',platform:'browser',minify:true,outfile:resolve(dest,'flagsmith.js')});
await cp('demo/live/audio',resolve(dest,'audio'),{recursive:true});
// A dashboard entry point without modifying its self-contained app.
const dashboard=await readFile(resolve(root,'index.html'),'utf8');
await writeFile(resolve(root,'index.html'),dashboard.replace('<body>','<body><a href="./demo/" style="display:block;padding:16px;background:#174932;color:white;font:600 16px system-ui;text-align:center">Try the live Lift demo →</a>'));
console.log(`Built ${local?config.provider:'cloud'} demo: dist/pages/demo/`);
