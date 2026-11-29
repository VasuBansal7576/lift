import config from './public-config.json';
import { browserIdentityEnv, resolveVisitorId } from '../../sites/shared/identity.js';
const $ = id => document.getElementById(id);
let sdk, identity, busy = false, active = false, consented = false, remembered = false;
let localMode = 'assigned', localCalm = false, generation = 0;
const offline = config.provider === 'offline' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const provider = offline ? 'LOCAL / OFFLINE · SIMULATED flag provider' : 'Flagsmith Cloud · SIMULATED demo';
const shop = () => $('shop').contentWindow.LiftDemoShop;
const store = (key,value) => {try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key,value); } catch {}};
const read = key => {try {return localStorage.getItem(key);} catch {return null;}};
const controlIds = ['off','on','assigned','calm','undo','revoke'];
function controls() { for(const id of controlIds) $(id).disabled = busy || !consented; $('start').disabled=busy; }
async function ready() {
  if (shop()) return;
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Shop not ready')),5000);$('shop').addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});});
  if (!shop()) throw new Error('Shop runtime unavailable');
}
function original() { shop()?.calm(false);shop()?.apply(false);$('variant').textContent='control';$('off').setAttribute('aria-pressed','true');$('on').setAttribute('aria-pressed','false');active=false; }
function fail() { original();$('returned').textContent='No fresh flag returned';$('calm-value').textContent='No fresh flag returned';$('status').textContent='Flagsmith unavailable or response invalid. Original shop restored (fail-open).';$('exposure').textContent='Not sent for failed evaluation'; }
async function evaluate(mode = 'assigned', calm = false) {
  if (busy || !consented) return;
  const gen = generation;
  busy=true;controls();original();$('status').textContent='Waiting for a fresh flag evaluation…';
  try {
    await ready();
    if (!offline) {
      if(!sdk) {
        const {createFlagsmithInstance} = await import('./flagsmith.js');
        if (gen !== generation) return;
        sdk=createFlagsmithInstance();
        await sdk.init({environmentID:config.environmentKey,api:config.api,identity,traits:{simulated:true,site:'s14_demo',lift_s14_mode:mode,lift_s14_calm:calm},cacheFlags:false,realtime:false,enableEvents:true,eventProcessorConfig:{eventsApiUrl:config.eventsUrl},fetch:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(6000),credentials:"omit"}),enableLogs:false});
      } else await sdk.setTraits({simulated:true,lift_s14_mode:mode,lift_s14_calm:calm});
      sdk.stopListening();
    } else {localMode=mode;localCalm=calm;}
    if(gen !== generation || !consented) return;
    const flag = offline ? {enabled:true,value:localMode==='on'?'treatment':'control'} : sdk.getAllFlags()[config.flag];
    const calmFlag = offline ? {enabled:localCalm,value:'calm'} : sdk.getAllFlags()[config.calmFlag];
    if(!flag || typeof flag.enabled!=='boolean' || !['control','treatment'].includes(flag.value) || !calmFlag || typeof calmFlag.enabled!=='boolean') throw new Error('Invalid response');
    const on = flag.enabled && flag.value==='treatment';
    shop().apply(on);
    shop().calm(calm && calmFlag.enabled);
    active=on;
    $('flag-name').textContent=config.flag;
    $('returned').textContent=JSON.stringify({enabled:flag.enabled,value:flag.value});
    $('calm-value').textContent=JSON.stringify({enabled:calmFlag.enabled,value:calmFlag.value});
    $('variant').textContent=on?'treatment':'control';
    $('off').setAttribute('aria-pressed',String(!on));$('on').setAttribute('aria-pressed',String(on));
    $('status').textContent=`Lift ${on?'on':'off'}. ${offline?'Local provider':'Flagsmith'} returned ${flag.value}${calm&&calmFlag.enabled?' · Calm mode allowed':''}.`;
    $('provider').textContent=provider;
    if(offline) $('exposure').textContent='LOCAL ONLY · SIMULATED exposure; nothing sent';
    else {
      // Explicit demo exposure metric, kept apart from conversion experiments.
      sdk.trackEvent('lift_s14_simulated_exposure',{traits:{simulated:true,variant:flag.value,comparison:mode!=='assigned'}});
      $('exposure').textContent='SIMULATED exposure queued';
      try {await sdk.flushEvents();$('exposure').textContent='SIMULATED exposure flush completed (not proof of warehouse ingestion)';}
      catch {$('exposure').textContent='SIMULATED exposure flush failed; no conversion claimed';}
    }
  } catch { if(gen===generation) fail(); }
  finally {busy=false;controls();}
}
async function start() {
  if(busy) return;
  consented=true;store('lift-s14-consent','yes');$('consent').hidden=true;
  // Use the existing sticky identity resolver, but never accept URL identity overrides in this demo.
  identity=resolveVisitorId({...browserIdentityEnv(),search:'',allowBotOverride:false});
  await evaluate();
}
function closeDrawer() {$('judge-panel').hidden=true;$('drawer-toggle').setAttribute('aria-expanded','false');$('drawer-toggle').focus();}
$('drawer-toggle').onclick=()=>{const open=$('judge-panel').hidden;$('judge-panel').hidden=!open;$('drawer-toggle').setAttribute('aria-expanded',String(open));if(open) $('drawer-close').focus();};
$('drawer-close').onclick=closeDrawer;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('judge-panel').hidden) {closeDrawer();e.preventDefault();}});
$('start').onclick=start;
$('decline').onclick=()=>{$('consent').hidden=true;$('provider').textContent='Consent declined · original shop';$('start').disabled=false;$('consent').hidden=false;$('status').textContent='No identity created and no request sent. You can start later.';};
$('off').onclick=()=>evaluate('off');$('on').onclick=()=>evaluate('on');$('assigned').onclick=()=>evaluate();
$('calm').onclick=()=>{$('calm-consent').hidden=false;$('allow-calm').focus();};
$('cancel-calm').onclick=()=>{$('calm-consent').hidden=true;$('calm').focus();};
$('allow-calm').onclick=()=>{$('calm-consent').hidden=true;evaluate(active?'on':'off',true);};
function undo() {remembered=false;store('lift-s14-keep',null);original();evaluate('off',false);}
$('undo').onclick=undo;
window.addEventListener('lift-demo-undo',undo);
window.addEventListener('lift-demo-keep',()=>{remembered=true;store('lift-s14-keep','yes');$('status').textContent='Calm preference saved on this browser. Undo clears it.';});
$('revoke').onclick=()=>{generation++;consented=false;original();sdk?.stopListening();sdk=null;store('lift-s14-consent',null);store('lift-s14-keep',null);$('consent').hidden=false;$('calm-consent').hidden=true;$('provider').textContent='Demo stopped · local consent cleared';$('status').textContent='Original restored. Existing demo identity data may remain in Flagsmith; no further requests are sent.';controls();};
window.addEventListener('pagehide',()=>sdk?.stopListening());
if(read('lift-s14-consent')==='yes') {await start();remembered=read('lift-s14-keep')==='yes';if(remembered) await evaluate(active?'on':'off',true);}
