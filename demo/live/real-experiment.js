// Real visitor cohort is separate from simulated comparisons and automated proofs.
import config from './public-config.json';
const $ = id => document.getElementById(id);
const get = key => {try{return sessionStorage.getItem(key);}catch{return null;}};
const set = (key,value) => {try{sessionStorage.setItem(key,value);}catch{}};
let sdk, participant, pending = false, enrolled = false, exposed = false, converted = false;
let keyboardAction = false, pointerUsed = false, generation = 0, controller, requestError = false, eventAcks = 0;
const key = `lift-real-v1:${config.realExperiment?.id}`;
const state = message => { $('real-status').textContent = message; };
function showAssignment(flag) {
  $('provider').textContent='Flagsmith Cloud · real visitors, tiny sample';
  $('flag-name').textContent=config.realExperiment.flag;
  $('returned').textContent=`${flag.value} · enabled=${flag.enabled}`;
  $('variant').textContent=flag.value;
  $('off').setAttribute('aria-pressed',String(flag.value==='control'));$('on').setAttribute('aria-pressed',String(flag.value==='treatment'));
  $('status').textContent=`Real experiment assigned ${flag.value}. Comparison controls end participation.`;
  $('visitor').textContent='Anonymous session · transient identity';
  $('evaluated').textContent=`${new Date().toLocaleTimeString('en-GB')} · Cloud real experiment`;
  $('exposure').textContent='Submitted · warehouse ingestion pending';
  $('calm-value').textContent='Not part of this experiment';
  const count=$('shop').contentWindow.LiftDemoShop.repairs.length;
  $('repair-count').textContent=flag.value==='treatment' ? `${count} repairs live · real experiment assignment` : 'Original shop · real experiment control';
}
function stop(message) {
  generation++; enrolled = false; keyboardAction = false;
  controller?.abort(); sdk?.stopListening(); sdk = null;
  $('shop').contentWindow.LiftDemoShop?.endRealJourney();
  $('real-stop').disabled = true;
  $('provider').textContent='Real experiment stopped · original shop';
  $('variant').textContent='control';
  $('off').setAttribute('aria-pressed','true');$('on').setAttribute('aria-pressed','false');
  $('status').textContent='Original shop restored. Real experiment participation ended.';
  $('repair-count').textContent='Original shop · no repairs applied';
  state(message);
}
export function comparisonStarted() {
  // Once a visitor explores a forced variant, no later conversion is attributed.
  set(key+':comparison','yes');
  if(enrolled||pending) stop('Comparison mode · this session is excluded from further real experiment events.');
}
async function start() {
  if(pending || enrolled) return;
  if(navigator.webdriver || get(key+':comparison') || get(key+':exposed')) {
    state('Not enrolled: automated browser, prior exposure, or comparison session. Explore the simulated demo instead.');return;
  }
  if(!config.realExperiment?.id || config.provider!=='cloud') {state('Real experiment unavailable. No event sent.');return;}
  pending=true; const gen=++generation; $('real-start').disabled=true;$('real-stop').disabled=false;
  controller = new AbortController();requestError=false;eventAcks=0;
  state('Checking your consented experiment assignment…');
  try {
    participant = `lift-real-${crypto.randomUUID()}`; // session-only, no shared passport/browser identity
    const {createFlagsmithInstance} = await import('./flagsmith.js');
    if(gen!==generation)return;
    sdk=createFlagsmithInstance();
    await sdk.init({environmentID:config.environmentKey,api:config.api,evaluationContext:{identity:{identifier:participant,transient:true,traits:{lift_real_visitor:{value:true,transient:true}}}},
      cacheFlags:false,realtime:false,enableAnalytics:false,enableEvents:true,
      eventProcessorConfig:{eventsApiUrl:config.eventsUrl,flushInterval:0},enableLogs:false,
      fetch:async(url,options)=>{
        try {
          const response=await fetch(url,{...options,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(6000)])});
          if(!response.ok)throw new Error('Request refused');
          if(String(url).startsWith(config.eventsUrl))eventAcks++;
          return response;
        }catch(error){requestError=true;throw error;}
      }});
    sdk.stopListening();if(gen!==generation)return;
    if(requestError)throw new Error('Evaluation failed');
    const flag=sdk.getAllFlags()[config.realExperiment.flag];
    if(!flag?.enabled || !flag.experiment?.inExperiment || flag.experiment.id!==config.realExperiment.id || !['control','treatment'].includes(flag.value))
      throw new Error('Not enrolled in the expected running experiment');
    const frame=$('shop').contentWindow;
    frame.LiftDemoShop.calm(false);frame.LiftDemoShop.apply(flag.value==='treatment');frame.LiftDemoShop.xray(false);
    frame.LiftDemoShop.resetRealJourney();
    frame.document.addEventListener('pointerdown',pointer,true);
    frame.document.addEventListener('keydown',keyboard,true);
    frame.addEventListener('lift:converted',complete);
    exposed=true;converted=false;pointerUsed=false;keyboardAction=false;
    // Deduplicate before sending: uncertain delivery is never retried as another exposure.
    set(key+':exposed','yes');
    sdk.getExperimentFlag(config.realExperiment.flag);
    await sdk.flushEvents();if(gen!==generation)return;
    if(requestError||eventAcks<1)throw new Error('Exposure delivery unconfirmed');
    enrolled=true;showAssignment(flag);
    $('real-stop').disabled=false;
    frame.focus();frame.document.getElementById('email').focus();
    state(`Assigned ${flag.value} by Flagsmith · exposure submitted (ingestion pending). Use only the keyboard inside the shop. Sample checkout values are supplied; no payment is made.`);
  } catch {if(gen===generation){$('shop').contentWindow.LiftDemoShop?.apply(false);stop('Experiment unavailable or delivery unconfirmed. Original shop restored. No winner inferred.');}}
  finally {pending=false;}
}
function pointer(e) {if((enrolled||pending)&&e.isTrusted) pointerUsed=true;}
function keyboard(e) {if((enrolled||pending)&&e.isTrusted&&['Enter',' '].includes(e.key))keyboardAction=true;}
async function complete() {
  if(!enrolled||!exposed||converted||pointerUsed||!keyboardAction||navigator.webdriver)return;
  converted=true;const gen=generation;
  sdk.trackEvent(config.realExperiment.event,{traits:{lift_real_visitor:true}});
  try {const before=eventAcks;await sdk.flushEvents();if(requestError||eventAcks<=before)throw new Error('Delivery unconfirmed');if(gen===generation)state('Keyboard checkout completed · conversion submitted (ingestion pending). No purchase or payment was made.');}
  catch {if(gen===generation){stop('Checkout completed locally; event delivery unconfirmed. It is not counted as a confirmed conversion here.');$('shop').contentWindow.LiftDemoShop?.apply(false);}}
}
$('real-start').onclick=start;
$('real-stop').onclick=()=>{stop('Stopped · no further real experiment requests. Submitted anonymous events cannot be recalled here.');$('shop').contentWindow.LiftDemoShop?.apply(false);};
window.addEventListener('pagehide',()=>stop('Stopped'));
export async function refreshRealCounts() {
  try {
    const response=await fetch('./real-results.json',{cache:'no-store',credentials:'omit'});
    if(!response.ok)throw new Error(); const data=await response.json();
    if(data.experimentId!==config.realExperiment?.id || data.label!=='real visitors, tiny sample')throw new Error();
    const arms=data.arms;
    if(!arms || !['control','treatment'].every(k=>Number.isSafeInteger(arms[k]?.exposures)&&Number.isSafeInteger(arms[k]?.conversions)&&arms[k].exposures>=0&&arms[k].conversions>=0&&arms[k].conversions<=arms[k].exposures))throw new Error();
    $('real-counts').textContent=`Flagsmith aggregate: control ${arms.control.exposures} exposed / ${arms.control.conversions} converted; treatment ${arms.treatment.exposures} exposed / ${arms.treatment.conversions} converted.`;
    $('real-asof').textContent=`Results as of ${data.asOf || 'not yet materialized'} · exported ${data.exportedAt}. Static aggregate snapshot, not a live event counter.`;
    const i=data.inference;
    $('real-inference').textContent=i && ['control','treatment'].every(k=>arms[k].exposures>=50&&arms[k].conversions>=5) && [i.chanceToWin,i.ciLow,i.ciHigh].every(Number.isFinite)
      ? `Flagsmith treatment win probability ${(100*i.chanceToWin).toFixed(1)}%; lift interval ${i.ciLow.toFixed(3)} to ${i.ciHigh.toFixed(3)}. No automatic rollout. Small self-selected demo sample, not real-store lift or disabled-user outcomes.`
      : 'Not enough data · no winner declared. Small, self-selected demo visits cannot establish real-store lift or disabled-user outcomes.';
  } catch {
    $('real-asof').textContent='No current aggregate snapshot available.';
    $('real-counts').textContent='Aggregate counts unavailable · no values invented.';
    $('real-inference').textContent='Not enough data · no winner declared.';
  }
}
$('real-refresh').onclick=refreshRealCounts;
void refreshRealCounts();
