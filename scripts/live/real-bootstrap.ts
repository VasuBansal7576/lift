/** Creates only the dedicated real visitor experiment. Never sends test events. */
import {readFile,writeFile} from 'node:fs/promises';
import {settings,admin,rows} from '../l3-v2-admin.mjs';
import {featureCreatePayload,experimentCreatePayload} from '../../agent/src/payloads.ts';
const s=settings({selfhost:false}), request=admin(s);
const flag='lift_live_keyboard_checkout', event='lift_live_keyboard_checkout_completed';
const marker='Real visitors, tiny sample · Lift keyboard demo';
const existing=rows(await request('GET',`projects/${s.project}/features/`)).find((f:any)=>f.name===flag);
if(existing&&!existing.description?.startsWith(marker))throw new Error('Foreign flag');
const f=existing||await request('POST',`projects/${s.project}/features/`,featureCreatePayload(flag,marker+'. Consented anonymous session events only. Automated and comparison visits excluded. No payments, no disability traits, no winner without data.',0));
const metricName='Real visitor keyboard demo checkout completed';
const metrics=rows(await request('GET',`environments/${s.key}/experiment-metrics/`));
const metric=metrics.find((m:any)=>m.name===metricName)||await request('POST',`environments/${s.key}/experiment-metrics/`,{name:metricName,aggregation:'occurrence',direction:'up',definition:{version:1,event}});
const fullMetric=await request('GET',`environments/${s.key}/experiment-metrics/${metric.id}/`);
if(fullMetric.definition?.event!==event)throw new Error('Metric event mismatch');
const experiments=rows(await request('GET',`environments/${s.key}/experiments/`));
let experiment=experiments.find((e:any)=>(typeof e.feature==='number'?e.feature:e.feature.id)===f.id&&e.status!=='completed');
if(!experiment)experiment=await request('POST',`environments/${s.key}/experiments/`,experimentCreatePayload({featureId:f.id,treatmentId:f.multivariate_options[0].id,metricId:metric.id,name:marker,hypothesis:'Consented real visitors may complete the demo checkout with keyboard activation more often with the axe-gated accessibility repair. Tiny self-selected sample; no real-store or disabled-user inference.'}));
if(process.argv.includes('--start-after-gate')&&experiment.status!=='running'){
 const gateIndex=process.argv.indexOf('--gate');
 if(gateIndex<0)throw new Error('--gate fresh evidence JSON required');
 const evidence=JSON.parse(await readFile(process.argv[gateIndex+1],'utf8'));
 const {createHash}=await import('node:crypto');
 const source=createHash('sha256').update(Buffer.concat(await Promise.all(['runtime/checkout-treatment.json','demo/live/shop.js','scripts/live/build.mjs'].map(p=>readFile(p))))).digest('hex');
 if(evidence.axeViolations!==0 || evidence.sourceSha256!==source || !Number.isFinite(Date.parse(evidence.checkedAt)) || Date.now()<Date.parse(evidence.checkedAt) || Date.now()-Date.parse(evidence.checkedAt)>3600000)throw new Error('Fresh matching treatment gate required');
 experiment=await request('POST',`environments/${s.key}/experiments/${experiment.id}/start/`,{});
}
const config=JSON.parse(await readFile('demo/live/public-config.json','utf8'));
config.realExperiment={id:experiment.id,flag,event,metricId:metric.id};
await writeFile('demo/live/public-config.json',JSON.stringify(config,null,2)+'\n');
console.log(JSON.stringify({flag,featureId:f.id,experimentId:experiment.id,metricId:metric.id,status:experiment.status,event,testEventsSent:0}));
