import { comparisonStarted } from './real-experiment.js';
import config from './public-config.json';
import { browserIdentityEnv, resolveVisitorId } from '../../sites/shared/identity.js';
const $ = id => document.getElementById(id);
const offline = config.provider === 'offline' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const provider = offline ? 'LOCAL / OFFLINE · SIMULATED flag provider' : 'Flagsmith Cloud · SIMULATED demo';
const CACHE_TTL = 5 * 60_000;
let sdk, identity, cacheKey, busy = false, active = false, consented = false, generation = 0;
let requestFailure, sentEvents = 0;
const memory = new Map();
const shop = () => $('shop').contentWindow.LiftDemoShop;
const store = (storage, key, value) => {try {value === null ? storage.removeItem(key) : storage.setItem(key,value);} catch {}};
const read = (storage, key) => {try {return storage.getItem(key);} catch {return null;}};
const remember = (key,value) => store(localStorage,key,value);
const controlIds = ['off','on','assigned','calm','undo','revoke'];
function controls() {
  for (const id of controlIds) $(id).disabled = busy || !consented;
  $('start').disabled = busy;
  $('xray').disabled = busy || !active;
}
function cache() {
  try {return JSON.parse(read(sessionStorage,cacheKey) || memory.get(cacheKey) || '{}');} catch {return {};}
}
function saveCache(value) {
  memory.set(cacheKey,JSON.stringify(value));
  store(sessionStorage,cacheKey,JSON.stringify(value));
}
async function ready() {
  if (shop()) return;
  await new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error('Shop not ready')),5000);
    $('shop').addEventListener('load',() => {clearTimeout(timer);resolve();},{once:true});
  });
  if (!shop()) throw new Error('Shop runtime unavailable');
}
function original() {
  shop()?.calm(false); shop()?.apply(false); active = false;
  $('variant').textContent = 'control';
  $('off').setAttribute('aria-pressed','true'); $('on').setAttribute('aria-pressed','false');
  $('repair-count').textContent = 'Original shop · no repairs applied';
  $('xray').checked = false; $('xray').disabled = true;
}
function fail(error = {}) {
  original();
  const reason = error.status === 429 ? 'HTTP 429 · Flagsmith rate limit / quota reached' :
    error.status ? `Flagsmith HTTP ${error.status}` : 'Flagsmith unavailable or response invalid';
  $('returned').textContent = `${reason} · original shop`;
  $('calm-value').textContent = 'Not applied';
  $('evaluated').textContent = `${new Date().toLocaleTimeString('en-GB')} · failed; retry cooldown`;
  $('status').textContent = `${reason}. Original shop restored (fail-open). No stale repair is served.`;
  $('exposure').textContent = 'Not sent for failed evaluation';
  if (cacheKey) saveCache({failure:{status:error.status || 0,until:error.until || Date.now()+(error.status===429?60_000:30_000)}});
}
async function cloudFetch(url,options) {
  try {
    const held = cache().failure;
    if (!consented || held?.until > Date.now()) throw Object.assign(new Error('Demo request paused'),{status:held?.status || 0});
    const response = await fetch(url,{...options,signal:AbortSignal.timeout(6000),credentials:'omit'});
    if (!response.ok) throw Object.assign(new Error('Flagsmith HTTP failure'),{status:response.status});
    if (String(url).startsWith(config.eventsUrl)) sentEvents++;
    return response;
  } catch (error) {
    requestFailure = {status:error.status || 0};
    if (!busy && consented) {fail(requestFailure);controls();}
    throw error;
  }
}
function valid(entry) {
  return entry && typeof entry.flag?.enabled === 'boolean' && ['control','treatment'].includes(entry.flag.value) &&
    typeof entry.calmFlag?.enabled === 'boolean' && entry.calmFlag.value === 'calm' &&
    Number.isFinite(entry.at) && Date.now() >= entry.at && Date.now()-entry.at < CACHE_TTL;
}
function display(entry,calm,cached) {
  const {flag,calmFlag} = entry;
  const on = flag.enabled && flag.value === 'treatment';
  shop().apply(on); shop().calm(calm && calmFlag.enabled); active = on;
  $('xray').checked = on;
  const count = shop().xray(on);
  $('repair-count').textContent = on ? `${count} repairs live · ${offline?'local demo provider':'served by Flagsmith'}` : 'Original shop · no repairs applied';
  $('flag-name').textContent = config.flag;
  $('returned').textContent = `${flag.value} · enabled=${flag.enabled}`;
  $('calm-value').textContent = `${calmFlag.value} · enabled=${calmFlag.enabled}`;
  $('variant').textContent = on ? 'treatment' : 'control';
  $('evaluated').textContent = `${new Date(entry.at).toLocaleTimeString('en-GB')} · ${entry.ms}ms · ${cached?'session cache (≤5 min)':offline?'local':'Cloud'}`;
  $('off').setAttribute('aria-pressed',String(!on)); $('on').setAttribute('aria-pressed',String(on));
  $('status').textContent = `Lift ${on?'on':'off'}. ${offline?'Local provider':'Flagsmith'} returned ${flag.value}${cached?' · session cache':''}${calm&&calmFlag.enabled?' · Calm mode allowed':''}.`;
  $('provider').textContent = provider;
  $('exposure').textContent = entry.exposure || 'queued · SIMULATED';
}
async function evaluate(mode = 'assigned', calm = false) {
  if (busy || !consented) return;
  comparisonStarted();
  const gen = generation, key = `${mode}:${calm}`, start = performance.now();
  busy = true; controls(); original(); requestFailure = null;
  $('status').textContent = 'Checking this session’s evaluation…';
  try {
    await ready();
    const saved = cache();
    if (saved.failure?.until > Date.now()) {fail(saved.failure);return;}
    if (valid(saved[key])) {display(saved[key],calm,true);return;}
    if (!offline) {
      if (!sdk) {
        const {createFlagsmithInstance} = await import('./flagsmith.js');
        if (gen !== generation) return;
        sdk = createFlagsmithInstance();
        await sdk.init({environmentID:config.environmentKey,api:config.api,identity,
          traits:{simulated:true,site:'s14_demo',lift_s14_mode:mode,lift_s14_calm:calm},
          cacheFlags:false,realtime:false,enableEvents:true,
          eventProcessorConfig:{eventsApiUrl:config.eventsUrl,flushInterval:0},fetch:cloudFetch,enableLogs:false});
      } else await sdk.setTraits({simulated:true,lift_s14_mode:mode,lift_s14_calm:calm});
      sdk.stopListening();
    }
    if (gen !== generation || !consented) return;
    if (requestFailure) throw requestFailure;
    const entry = {
      flag:offline ? {enabled:true,value:mode==='on'?'treatment':'control'} : sdk.getAllFlags()[config.flag],
      calmFlag:offline ? {enabled:calm,value:'calm'} : sdk.getAllFlags()[config.calmFlag],
      at:Date.now(),ms:Math.round(performance.now()-start),exposure:'queued · SIMULATED',
    };
    if (!valid(entry)) throw new Error('Invalid response');
    display(entry,calm,false);
    if (offline) entry.exposure = 'Not sent · LOCAL / OFFLINE';
    else {
      const before = sentEvents;
      sdk.trackEvent('lift_s14_simulated_exposure',{traits:{simulated:true,variant:entry.flag.value,comparison:mode!=='assigned'}});
      await sdk.flushEvents();
      if (requestFailure) throw requestFailure;
      entry.exposure = sentEvents>before ? 'sent · SIMULATED; ingestion unverified' : 'queued · SIMULATED; not yet confirmed sent';
    }
    if (gen !== generation || !consented) return;
    $('exposure').textContent = entry.exposure;
    saveCache({...saved,failure:undefined,[key]:entry});
  } catch (error) {if (gen === generation) fail(requestFailure || error);}
  finally {busy = false;controls();}
}
async function start() {
  if (busy) return;
  consented = true; remember('lift-s14-consent','yes'); $('consent').hidden = true;
  identity = resolveVisitorId({...browserIdentityEnv(),search:'',allowBotOverride:false});
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity)))].map(x=>x.toString(16).padStart(2,'0')).join('');
  $('visitor').textContent = `visitor-${hash.slice(0,8)}`;
  cacheKey = `lift-s14-v2:${config.environmentKey}:${hash}`;
  await evaluate();
}
function closeDrawer() {$('judge-panel').hidden=true;$('drawer-toggle').setAttribute('aria-expanded','false');$('drawer-toggle').focus();}
$('drawer-toggle').onclick=()=>{const open=$('judge-panel').hidden;$('judge-panel').hidden=!open;$('drawer-toggle').setAttribute('aria-expanded',String(open));if(open)$('drawer-close').focus();};
$('drawer-close').onclick=closeDrawer;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('judge-panel').hidden){closeDrawer();e.preventDefault();}});
$('start').onclick=start;
$('decline').onclick=()=>{$('provider').textContent='Consent declined · original shop';$('status').textContent='No identity created and no request sent. You can start later.';};
$('off').onclick=()=>evaluate('off');$('on').onclick=()=>evaluate('on');$('assigned').onclick=()=>evaluate();
$('xray').onchange=()=>shop()?.xray($('xray').checked);
$('calm').onclick=()=>{$('calm-consent').hidden=false;$('allow-calm').focus();};
$('cancel-calm').onclick=()=>{$('calm-consent').hidden=true;$('calm').focus();};
$('allow-calm').onclick=()=>{$('calm-consent').hidden=true;evaluate(active?'on':'off',true);};
function undo(){remember('lift-s14-keep',null);original();evaluate('off',false);}
$('undo').onclick=undo;window.addEventListener('lift-demo-undo',undo);
window.addEventListener('lift-demo-keep',()=>{remember('lift-s14-keep','yes');$('status').textContent='Calm preference saved on this browser. Undo clears it.';});
$('revoke').onclick=()=>{
  generation++;consented=false;original();sdk?.stopListening();sdk=null;
  memory.delete(cacheKey);store(sessionStorage,cacheKey,null);
  remember('lift-s14-consent',null);remember('lift-s14-keep',null);
  $('consent').hidden=false;$('calm-consent').hidden=true;$('provider').textContent='Demo stopped · local consent cleared';
  $('status').textContent='Original restored. Existing demo identity data may remain in Flagsmith; no further requests are sent.';controls();
};
window.addEventListener('pagehide',()=>sdk?.stopListening());
if(read(localStorage,'lift-s14-consent')==='yes') {await start();if(read(localStorage,'lift-s14-keep')==='yes')await evaluate(active?'on':'off',true);}
