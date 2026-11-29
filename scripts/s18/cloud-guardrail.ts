/** Dedicated Cloud round trip. Approval is an agent stand-in, not a human decision. */
import dotenv from 'dotenv';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Admin, ApiError, snapshot, digest } from '../../guardrail/admin.ts';
import { scan } from '../../guardrail/scan.ts';
import { config } from '../../guardrail/stats.ts';
import { propose, applyProposal } from '../../guardrail/proposals.ts';
import { compensate } from '../../guardrail/recovery.ts';
import { panelSourceRevision } from '../../guardrail/panel-revision.ts';
import { runPanel } from '../../panel/index.ts';
import { featureCreatePayload } from '../../agent/src/payloads.ts';
import type { Feature, Proposal } from '../../guardrail/types.ts';
dotenv.config({path:resolve(homedir(),'.config/lift/lift.env'),quiet:true});
if (!process.argv.includes('--apply-dedicated-cloud')) throw new Error('Use --apply-dedicated-cloud for the authorized disposable Cloud exercise');
const out=resolve(process.argv[2]), name='lift_guardrail_cloud_e2e';
await mkdir(out,{recursive:true});
const admin=new Admin(process.env.FLAGSMITH_ADMIN_API_URL!,process.env.FLAGSMITH_ADMIN_API_TOKEN!);
if(new URL(admin.baseUrl).hostname!=='api.flagsmith.com') throw new Error('Expected Cloud');
const project=Number(process.env.FLAGSMITH_PROJECT_ID), environmentKey=process.env.FLAGSMITH_ENVIRONMENT_KEY!;
const scope={baseUrl:admin.baseUrl,project,environmentKey,flag:name};
const log=async(event:string,detail:unknown={})=>{const row={at:new Date().toISOString(),event,detail};console.log(JSON.stringify(row));await appendFile(resolve(out,'flow.jsonl'),JSON.stringify(row)+'\n');};
if((await admin.list<Feature>(`projects/${project}/features/`)).some(f=>f.name===name))throw new Error('Dedicated flag already exists; refusing to take ownership');
let feature:Feature|undefined, proposal:Proposal|undefined, segment:number|undefined;
const evaluation='https://edge.api.flagsmith.com/api/v1/';
const html=`<!doctype html><html lang="en"><title>Guardrail Cloud exercise</title><meta name="viewport" content="width=device-width"><style>body{font:20px system-ui;color:#111;background:white}button,span{padding:20px;background:#113c52;color:white;display:inline-block}</style><main><h1>SIMULATED keyboard journey</h1><p>Real Cloud administration; no real visitor events. APPROVE is an agent stand-in.</p><div id="action"></div></main><script>fetch('${evaluation}flags/',{headers:{'X-Environment-Key':'${environmentKey}'}}).then(r=>r.json()).then(fs=>{const f=fs.find(f=>f.feature.name==='${name}');const t=f.feature_state_value==='control'?'button':'span';const el=document.createElement(t);el.textContent='Continue';el.onclick=()=>{el.textContent='Finished'};document.getElementById('action').append(el)});</script></html>`;
const server=createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)});
await new Promise<void>(r=>server.listen(4460,'127.0.0.1',r));
try {
 feature=await admin.request<Feature>('POST',`projects/${project}/features/`,featureCreatePayload(name,'Disposable Lift Cloud Guardrail exercise. SIMULATED panel; agent stand-in APPROVE; delete after compensation.',0));
 await log('dedicated_created',{feature:feature.id,name});
 const s=await snapshot(admin,scope);await log('read',{fingerprint:s.fingerprint});
 const report=await scan({snapshot:s,url:'http://127.0.0.1:4460/',task:{description:'Continue',success:{kind:'text',includes:'Finished'}},evaluationUrl:evaluation,config:config({}),panelRevision:await panelSourceRevision(resolve('panel/index.ts')),outputDir:resolve(out,'scan'),runPanel:input=>runPanel({...input,personas:['keyboard']}),panelConfig:{provider:'heuristic',maxSteps:16,maxTimeMs:30000}});
 await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));
 await log('scanned',{gates:report.gates,keyboard:report.cards.find(c=>c.need==='keyboard'),breaches:report.breaches});
 const breach=report.breaches.find(b=>b.need==='keyboard'&&b.fallback==='$control');
 if(!breach)throw new Error('Expected measured keyboard regression not established; refusing write');
 proposal=propose(s,{kind:'segment',need:'keyboard',variant:'$control'},'Dedicated Cloud E2E: measured simulated keyboard regression; agent stand-in approval disclosed.',10,report.gates,digest(report));
 await writeFile(resolve(out,'proposal.json'),JSON.stringify(proposal,null,2));
 await log('proposed',{id:proposal.id,action:proposal.action,approval:'AUTOMATED STAND-IN; not a human reviewer'});
 await applyProposal(admin,proposal,resolve(out,'audit.jsonl'),{isTTY:true,write:message=>{void appendFile(resolve(out,'approval.txt'),message)},readLine:async()=>`APPROVE ${proposal!.id}`});
 const verified=await snapshot(admin,scope);segment=verified.state.segment_overrides.find(x=>!s.state.segment_overrides.some(b=>b.segment.id===x.segment.id))?.segment.id;
 if(!segment)throw new Error('Missing created segment');
 const native=await admin.get<any>(`projects/${project}/segments/${segment}/`);
 if(!JSON.stringify(native.rules).includes('lift_need'))throw new Error('Missing lift_need routing rule');
 await log('verified',{segment,rule:native.rules,fingerprint:verified.fingerprint});
 const recovery=await compensate(admin,proposal,segment,log);
 await log('compensate',recovery);
 if(!['compensated_verified','already_clean'].includes(recovery.status))throw new Error('Compensation needs manual intervention');
} finally {
 // Only resources created by this invocation. Never touch pre-existing flags/segments.
 if(feature){
  if(!segment){const audit=await import('node:fs/promises').then(fs=>fs.readFile(resolve(out,'audit.jsonl'),'utf8')).catch(()=>'');for(const line of audit.trim().split('\n')){try{const row=JSON.parse(line);if(row.event==='segment_created')segment=row.detail.segment}catch{}}}
  await admin.request('DELETE',`projects/${project}/features/${feature.id}/`);
  if(segment){try{await admin.request('DELETE',`projects/${project}/segments/${segment}/`)}catch(e){if(!(e instanceof ApiError&&e.status===404))throw e}}
  const flags=await admin.list<Feature>(`projects/${project}/features/`), segments=await admin.list<{id:number}>(`projects/${project}/segments/`);
  if(flags.some(f=>f.id===feature!.id)||segments.some(s=>s.id===segment))throw new Error('Deletion readback failed');
  for(const path of [`projects/${project}/features/${feature.id}/`,...(segment?[`projects/${project}/segments/${segment}/`]:[])]){
   try{await admin.get(path);throw new Error('Deleted resource still readable')}catch(e){if(!(e instanceof ApiError&&e.status===404))throw e}
  }
  await log('deleted_readback_clean',{feature:feature.id,segment,detail404:true});
 }
 await new Promise<void>(r=>server.close(()=>r()));
}
