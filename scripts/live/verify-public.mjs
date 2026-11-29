// Run after main's Pages deployment succeeds. No credentials or identity creation.
const base='https://vasubansal7576.github.io/lift/demo/';
const checked=[];
for(const path of ['', 'shop/', 'judge.js', 'flagsmith.js', 'audio/evidence.json', 'real-results.json']) {
 const res=await fetch(new URL(path,base),{cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw new Error(`Public demo asset ${path||'index'} returned ${res.status}`);
 const text=await res.text();
 if(!path&&(!text.includes('Same jacket.')||!text.includes('Consent &amp; join real experiment')))throw new Error('Expected demo HTML is absent');
 if(path==='audio/evidence.json'&&JSON.parse(text).after.axeViolations!==0)throw new Error('Published treatment gate is not clean');
 if(path==='real-results.json'&&JSON.parse(text).label!=='real visitors, tiny sample')throw new Error('Expected real aggregate snapshot is absent');
 checked.push(path||'index');
}
console.log(JSON.stringify({at:new Date().toISOString(),url:base,staticAssets:'PASS',checked,next:'Open a fresh browser tab, consent, and verify actual Cloud control/treatment, audio and Undo. Measure public-host first paint separately.'},null,2));
