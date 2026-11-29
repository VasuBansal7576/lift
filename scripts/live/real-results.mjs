// Export only aggregate counts; the Admin key never enters the Pages bundle.
import {readFile,writeFile} from 'node:fs/promises';
import {settings,admin} from '../l3-v2-admin.mjs';
export function aggregate(envelope,config) {
  const r=envelope?.results, metric=r?.payload?.metrics?.find(m=>m.metric_id===config.metricId);
  let arms=null,inference=null;
  if(r?.as_of && !r.last_error_at && metric?.variants) {
    /** @type {Record<string,{exposures:number,conversions:number}>} */
    const values={};
    for(const key of ['control','treatment']) {
      const v=metric.variants[key];
      if(!Number.isSafeInteger(v?.n)||!Number.isSafeInteger(v?.sum)||v.n<0||v.sum<0||v.sum>v.n)throw new Error('Invalid or nonbinary aggregate; refusing to publish');
      values[key]={exposures:v.n,conversions:v.sum};
    }
    arms=values;
    const i=metric.inference?.treatment;
    if(arms.control.exposures>=50&&arms.treatment.exposures>=50&&arms.control.conversions>=5&&arms.treatment.conversions>=5&&[i?.chance_to_win,i?.ci_low,i?.ci_high].every(Number.isFinite)&&i.chance_to_win>=0&&i.chance_to_win<=1)
      inference={chanceToWin:i.chance_to_win,ciLow:i.ci_low,ciHigh:i.ci_high};
  }
  return {label:'real visitors, tiny sample',experimentId:config.id,exportedAt:new Date().toISOString(),asOf:r?.as_of||null,arms,inference};
}
export async function exportResults() {
  const config=JSON.parse(await readFile('demo/live/public-config.json','utf8')).realExperiment;
  if(!config)throw new Error('Bootstrap the real experiment first');
  const s=settings({selfhost:false}),request=admin(s);
  const result=await request('GET',`environments/${s.key}/experiments/${config.id}/results/`);
  const safe=aggregate(result,config);
  await writeFile('demo/live/real-results.json',JSON.stringify(safe,null,2)+'\n');
  console.log(JSON.stringify(safe));
}
if(process.argv[1]?.endsWith('/real-results.mjs'))await exportResults();
