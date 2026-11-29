import {describe,it,expect} from 'vitest';
import {aggregate} from '../../scripts/live/real-results.mjs';
const config={id:12,metricId:10};
const result=(n=2,sum=1)=>({results:{as_of:'2026-11-29T12:00:00Z',payload:{metrics:[{metric_id:10,variants:{control:{n,sum},treatment:{n,sum}},inference:{treatment:{chance_to_win:0.9,ci_low:-0.1,ci_high:0.3}}}]}}});
describe('anonymous real experiment aggregate',()=>{
 it('never invents zero counts for unmaterialized results',()=>{expect(aggregate({},config).arms).toBeNull()});
 it('exports exact counts without small-sample inference',()=>{const d=aggregate(result(),config);expect(d.arms?.control).toEqual({exposures:2,conversions:1});expect(d.inference).toBeNull()});
 it('requires the bound metric and rejects impossible counts',()=>{expect(aggregate(result(),{...config,metricId:99}).arms).toBeNull();expect(()=>aggregate(result(2,3),config)).toThrow()});
 it('never exposes native errors or arbitrary payload fields',()=>{const raw:any=result();raw.results.last_error_at='yesterday';raw.secret='private';const d=aggregate(raw,config);expect(d.arms).toBeNull();expect(JSON.stringify(d)).not.toContain('private')});
 it('only publishes native inference above the explicit sample floor',()=>{expect(aggregate(result(50,5),config).inference?.chanceToWin).toBe(0.9)});
});
