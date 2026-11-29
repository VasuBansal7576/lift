// Read-only Cloud proof: native experiment binding and no invented visitor results.
import {settings,admin} from '../l3-v2-admin.mjs';
import {readFile,writeFile} from 'node:fs/promises';
const s=settings({selfhost:false}),r=admin(s),c=JSON.parse(await readFile('demo/live/public-config.json','utf8')).realExperiment;
const e=await r('GET',`environments/${s.key}/experiments/${c.id}/`);
const metric=await r('GET',`environments/${s.key}/experiment-metrics/${c.metricId}/`);
const feature=typeof e.feature==='object'?e.feature:await r('GET',`projects/${s.project}/features/${e.feature}/`);
if(feature.name!==c.flag||metric.definition?.event!==c.event||!e.metrics.some(m=>(typeof m.metric==='number'?m.metric:m.metric.id)===c.metricId))throw new Error('Native experiment / metric binding mismatch');
const proof={verifiedAt:new Date().toISOString(),experimentId:e.id,status:e.status,flag:feature.name,metricId:c.metricId,event:metric.definition.event,rollout:e.experiment_rollout,eventsGeneratedByThisVerification:0};
await writeFile('/Users/vasu/Desktop/lift-ops/proofs/s18/real/native.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
