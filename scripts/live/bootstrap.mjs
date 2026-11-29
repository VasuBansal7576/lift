// Local administration only. Never imported by a browser entry point.
import { writeFileSync } from 'node:fs';
import { settings, admin, rows } from '../l3-v2-admin.mjs';
import { featureCreatePayload } from '../../agent/src/payloads.ts';
const s = settings({selfhost:false}), request = admin(s);
const marker = 'SIMULATED · Lift S14 browser demo';
if (!s.key || s.key.startsWith('ser.') || !s.apiUrl.includes('flagsmith.com')) throw new Error('Cloud public client key required');
async function feature(name, multi) {
  let f = rows(await request('GET', `projects/${s.project}/features/?search=${name}`)).find(f=>f.name===name);
  if (f && !f.description?.includes(marker)) throw new Error('Foreign feature: refusing mutation');
  if (!f) f = await request('POST', `projects/${s.project}/features/`, multi ? featureCreatePayload(name,marker,50) : {name,description:marker,type:'STANDARD',default_enabled:false,initial_value:'calm'});
  return f;
}
async function segment(name, property, value) {
  let seg = rows(await request('GET', `projects/${s.project}/segments/?search=${name}`)).find(x=>x.name===name);
  if (seg && !seg.description?.includes(marker)) throw new Error('Foreign segment: refusing mutation');
  const payload = {name,description:marker,project:Number(s.project),rules:[{type:'ALL',conditions:[],rules:[{type:'ANY',rules:[],conditions:[{operator:'EQUAL',property,value}]}]}]};
  if (!seg) seg = await request('POST', `projects/${s.project}/segments/`,payload);
  return seg;
}
const flag = await feature('lift_s14_simulated_demo',true);
const calm = await feature('lift_s14_simulated_calm',false);
const on = await segment('lift_s14_simulated_on','lift_s14_mode','on');
const off = await segment('lift_s14_simulated_off','lift_s14_mode','off');
const quiet = await segment('lift_s14_simulated_calm','lift_s14_calm','true');
const future = f => s.adminUrl.replace(/\/v1\/?$/,'')+`/__future__/environments/${s.key}/features/${f.id}/`;
await request('PATCH',future(flag),{
  environment_default:{enabled:true,value:{type:'string',value:'control'},multivariate_options:[]},
  segment_overrides:[
    {segment:{id:on.id},enabled:true,priority:0,value:{type:'string',value:'treatment'},multivariate_options:[]},
    {segment:{id:off.id},enabled:true,priority:1,value:{type:'string',value:'control'},multivariate_options:[]},
  ],
});
// The multivariate option remains a 50% default allocation; segment overrides are explicit comparisons.
await request('PATCH',future(calm),{environment_default:{enabled:false,value:{type:'string',value:'calm'}},segment_overrides:[{segment:{id:quiet.id},enabled:true,priority:0,value:{type:'string',value:'calm'}}]});
const config = {provider:'cloud',environmentKey:s.key,api:s.apiUrl,eventsUrl:s.eventsUrl,flag:flag.name,calmFlag:calm.name};
writeFileSync('demo/live/public-config.json',JSON.stringify(config,null,2)+'\n');
console.log(JSON.stringify({createdOrVerified:true,flag:flag.name,calmFlag:calm.name,segments:[on.id,off.id,quiet.id],publicConfig:'demo/live/public-config.json'}));
