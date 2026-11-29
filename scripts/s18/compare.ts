import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {unmeasurable} from '../../panel/outcome.ts';
const root=process.argv[2]!, summary:any={label:'SIMULATED',matchedConfig:'scripts/s18/panel-config.json',targets:'scripts/s18/public-targets.json',limitations:['No real users. Before/after runs are not simultaneous; live pages can change.','Example renders its destination link client-side; static HTML alone was an incomplete diagnostic.'],rows:[]};
for(let i=0;i<4;i++){
 const before=JSON.parse(await readFile(resolve(root,'public-before',String(i),'panel.json'),'utf8'));
 const after=JSON.parse(await readFile(resolve(root,'public-fixed',String(i),'panel.json'),'utf8'));
 const b=before.before.results[0],a=after.before.results[0];
 summary.rows.push({url:b.entryUrl,task:before.task.description,before:{completion:b.completion,unknown:unmeasurable(b),steps:b.steps},after:{completion:a.completion,unknown:unmeasurable(a),steps:a.steps},beforeProof:b.screenshotPath,afterProof:a.screenshotPath});
}
summary.unknownBefore=summary.rows.filter((r:any)=>r.before.unknown).length/4;
summary.unknownAfter=summary.rows.filter((r:any)=>r.after.unknown).length/4;
await writeFile(resolve(root,'public-comparison.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
