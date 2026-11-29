# Captain's checkpoint03 framing corrections. Source content remains unmodified.
import re
for c in SC:
 if c['id']=='engine':c['duration']=5
 if c['id']=='owner':c['duration']=5
 if c['id']=='end':c['duration']=5
# Bring complete diagrams in quickly; the gate remains the focal point.
p=P/'compositions/gate.html';s=p.read_text().replace('stagger:.65','stagger:.12').replace('stagger:.7','stagger:.2').replace('},1);','},.4);').replace('},2.2);','},.6);');p.write_text(s)
p=P/'compositions/engine.html';s=p.read_text().replace('stagger:.5','stagger:.12').replace('stagger:.7','stagger:.15').replace('},3);','},1.5);').replace('},3.6);','},1.7);');p.write_text(s)
# Text-only diff has its own stage; do not leave the tiny export floating over a tiny browser.
p=P/'compositions/owner.html';s=p.read_text();s=s.replace('.source-patch{z-index:30;position:absolute;', '.source-patch{z-index:30;position:absolute;')
s=s.replace('left:300px;top:390px;width:1320px;height:430px','left:96px;top:275px;width:1728px;height:620px').replace('.source-patch pre{font-size:43px', '.source-patch pre{font-size:62px')
s=s.replace('},4.8);','},4.1);');p.write_text(s)
# Show the complete actual allocation control, not just a magnified unlabelled100.
p=P/'compositions/rollout.html';s=p.read_text().replace('allocation-weight.png','allocation-detail.png').replace('scale:1.05','scale:1').replace('scale:1.25,x:-80','scale:1.05,x:-25');p.write_text(s)
css=(P/'assets/cinema.css').read_text()+'''
#cloud-stage .cloud-window,#cloud-stage .api-panel{left:96px!important;top:340px!important;width:1728px!important;height:560px!important}
#cloud-stage .cloud-image{width:1728px!important}
#cloud-stage .api-label{font-size:42px!important}
#cloud-stage .api-belief h2{font-size:180px!important}
#cloud-stage .api-interval h2{font-size:82px!important}
#cloud-stage .api-interval p{font-size:44px!important}
#cloud-stage .ci-note{font-size:40px!important}
#cloud-stage .api-interval{left:680px!important;width:940px!important}
#rollout-stage .allocation-window{left:96px!important;top:330px!important;width:1728px!important;height:570px!important}
#rollout-stage .allocation-window img{width:1728px!important;height:570px!important;object-fit:contain}
#owner-stage .source-patch{left:96px!important;top:265px!important;width:1728px!important;height:630px!important;padding:60px!important}
#owner-stage .source-patch pre{font-size:64px!important;line-height:1.5!important}
#owner-stage .source-patch p{font-size:48px!important}
#calm-browser{left:96px!important;top:280px!important;width:1728px!important;height:620px!important}
#calm-stage .screen video{object-fit:contain;background:#F4F0E5}
#end-stage .end-lockup{left:96px!important;top:96px!important}
#end-stage .end-lockup h1{font-size:250px!important}
#end-stage .end-lockup p{font-size:58px!important}
#end-stage .end-url{left:96px!important;top:590px!important;font-size:62px!important;line-height:1.3!important;color:var(--accent)}
#end-stage .end-credit{font-size:40px!important;bottom:96px!important}
'''
(P/'assets/cinema.css').write_text(css)
p=P/'compositions/end.html';s=p.read_text().replace('github.com/VasuBansal7576/lift</p>','Try it live →<br>vasubansal7576.github.io/lift/demo</p>').replace('},1.5);','},.7);').replace('},.75);','},.35);');p.write_text(s)
if (P/'assets/footage/live-xray.mp4').exists():
 scene('live',0,5,head('See every repair.','Public live demo · served by Flagsmith.')+'<div class="live-screen"><video id="live-xray" class="clip" data-start="0" data-duration="5" data-track-index="1" src="assets/footage/live-xray.mp4" muted playsinline></video></div>'+source('X-ray: actual accessible names · SIMULATED demo'),enter('live','.header')+'tl.fromTo("#live-stage .live-screen",{scale:.96,y:35},{scale:1,y:0,duration:.65,ease:"expo.out"},0);tl.to("#live-stage .live-screen",{scale:1.03,y:-15,duration:1,ease:"expo.inOut"},3.5);','.live-screen{position:absolute;left:96px;top:300px;width:1728px;height:600px;overflow:hidden;border-radius:16px;background:#f4f4f0}.live-screen video{width:100%;height:100%;object-fit:cover}',desc='Genuine public GitHub Pages demo captured1920x1080DPR2 in a fresh Playwright profile. Consent then real Flagsmith treatment and X-ray labels:Email,edit text(was:edit text). No form submitted.',sim=True)
 live=SC.pop();idx=next(i for i,c in enumerate(SC) if c['id']=='url')+1;SC.insert(idx,live)
t=0
for c in SC:c['start']=t;t+=c['duration']
assert t<180,t

p=P/'compositions/cloud.html';s=p.read_text().replace('Real experiment. Real uncertainty.','Real experiment.').replace('Flagsmith Cloud · multivariate flag → measured outcome.','Simulated traffic. Wide credible interval.');p.write_text(s)

p=P/'compositions/skill.html';s=p.read_text().replace('assets/footage/skill-tight.mp4','assets/footage/skill-approval-line.mp4').replace('scale:1.08,y:-120','scale:1,y:-100').replace('scale:1.13,x:-45','scale:1,x:0,y:-115');p.write_text(s)
css=(P/'assets/cinema.css').read_text()+'\n#live-stage .header{top:96px!important}\n';(P/'assets/cinema.css').write_text(css)

# Keep introductory copy long enough before the camera takes over.
for name in ['approve','skill','calm']:
 p=P/'compositions'/f'{name}.html';s=p.read_text().replace('},1.25);','},2.5);');p.write_text(s)
p=P/'compositions/calm.html';s=p.read_text().replace('scale:1.08,y:-120','scale:1,y:-60').replace('scale:1.13,x:-45','scale:1,x:0,y:-75');s=re.sub(r'<p class="sub">.*?</p>','',s,flags=re.S);p.write_text(s)
p=P/'compositions/skill.html';s=p.read_text().replace('Open source. Agent operated.','Open source. One skill.').replace('Self-hosted Flagsmith + official CLI + Agent Skill.','Self-hosted Flagsmith. Official CLI.');p.write_text(s)
p=P/'compositions/owner.html';s=p.read_text().replace('Keep the repair. Export to your own code.','Export to your own code.').replace('},1.25);','},2.4);');s=re.sub(r'<pre>.*?</pre>','<pre><span class="pass">aria-label="Email address"</span></pre>',s,flags=re.S).replace('Actual exported diff · excerpt','Actual export · changed attribute').replace('Keep the repair in your own code.','Your repair. Your source.');s=s.replace('},1.7);','},1.8);');p.write_text(s)

css=(P/'assets/cinema.css').read_text()+\
'\n#skill-browser{top:400px!important}\n#calm-browser{top:320px!important}\n#owner-stage .source-patch{top:335px!important;height:560px!important}\n#owner-stage .source-patch pre{font-size:100px!important}\n';(P/'assets/cinema.css').write_text(css)
# Dedicated space for the CLI subtitle while its actual terminal prompt establishes.
css=(P/'assets/cinema.css').read_text()+'\n#skill-stage #skill-browser{top:400px!important}\n';(P/'assets/cinema.css').write_text(css)
# Large three-part gate, with one rejected candidate visibly bouncing away.
p=P/'compositions/gate.html';s=p.read_text();s=s.replace('</style>','''
.gate-track{left:150px!important;top:330px!important}.gate-box{width:500px!important;height:400px!important;padding:60px!important}.gate-box p{font-size:64px!important}.gate-box span{font-size:60px!important;margin-top:45px!important}.gate-link{width:60px!important}.gate-bottom{left:150px!important;top:820px!important;font-size:52px!important}.gate-reject{position:absolute;left:270px;top:440px;width:200px;height:170px;border:4px solid var(--fail);border-radius:16px;background:var(--ground);display:flex;align-items:center;justify-content:center;z-index:20}
</style>''')
s=s.replace('<p class="gate-bottom">','<div class="gate-reject" data-layout-ignore><svg width="100" height="100" viewBox="0 0 100 100"><path d="M20 20L80 80M80 20L20 80" stroke="#FF5A5F" stroke-width="12"/></svg></div><p class="gate-bottom">')
s=s.replace('window.__timelines["gate"]=tl;', '''tl.fromTo('#gate-stage .gate-reject',{opacity:0,scale:.6,x:0},{opacity:1,scale:1,duration:.22,ease:'expo.out'},.15);tl.to('#gate-stage .gate-reject',{x:240,duration:.35,ease:'expo.in'},.4);tl.to('#gate-stage .gate-reject',{x:70,y:170,rotation:-18,opacity:0,duration:.55,ease:'power2.out'},.75);window.__timelines["gate"]=tl;''');p.write_text(s)
# The running clock is explicitly elapsed;22.2s is the separately stated completed run.
p=P/'compositions/url.html';s=p.read_text().replace('Your URL. Tested preview.','URL to preview: 22.2s.').replace('seconds<br><span class="muted">submit → report</span>','elapsed seconds<br><span class="muted">recording sped up</span>');p.write_text(s)

for name in ['calm','repair']:
 p=P/'compositions'/f'{name}.html';s=p.read_text();n=[0]
 def timed_id(m):
  n[0]+=1;return f'<div id="{name}-label-{n[0]}" class="clip" data-start='
 s=re.sub(r'<div class="clip" data-start=',timed_id,s);p.write_text(s)

for c in SC:
 if c['id']=='cloud':c['description']='Actual Flagsmith Cloud UI, then source-backed API graphic. Eight hundred SIMULATED identities; greater than 99 percent is the model’s current belief. Relative-lift credible interval: plus 42.4 to plus 102.2 percent. The interval is wide; these are not human conversion results.'
 if c['id']=='owner':c['description']='Actual owner Approve and Undo controls. A reflowed actual export attribute, aria-label=Email address, fills the frame. This is an attribute excerpt, not an external source PR.'
 if c['id']=='next':c['description']='Six next-work beats:accessibility passport; bounded AI shopping-agent checkout; English plain language and Indian languages next; deploy regression guard; Talk to buy typed-command prototype, physical microphone unverified; paid disabled testers proposed, not recruited.'

(P/'v2-slots.json').write_text(json.dumps({'masterSeconds':179,'integrated':{'S11':['url:10s continuous elapsed clock','repair:6s exact SQLite tree excerpt','judges:6s read-only Flagsmith page'],'S14':['live:5s actual public X-ray','end:5s verified public CTA']},'pending':{'S12':{'slot':'needs + selected legacy proof','requires':'Reviewed per-persona traces/videos; SIMULATED label; source every pass/fail count'},'S13':{'slot':'evolve + selected legacy architecture/proof','requires':'Reviewed actual per-need scorecard, guarded typed APPROVE, Flagsmith segment write/read-back'}},'rule':'Replace exposition. Keep under180s. Never invent pending results.'},indent=2)+'\n')
# Omit the ambiguous carousel beat; give the sponsor actual readable UI.
for c in SC:
 if c['id']=='calm':
  c['duration']=6.5
  c['description']='SIMULATED inputs, two genuine page responses: one-step form, then the real Flagsmith-evaluated countdown pause. The carousel motor beat is omitted.'
 if c['id']=='cloud':c['duration']=11.5
p=P/'compositions/calm.html';s=p.read_text();s=re.sub(r'<video id="calm-motor".*?</video>','',s,flags=re.S);s=re.sub(r'<div id="calm-label-[^"]+" class="clip" data-start="6.5".*?</div>','',s,flags=re.S);s=re.sub(r'<div class="clip" data-start="6.5".*?</div>','',s,flags=re.S);s=re.sub(r'tl.fromTo\("#calm-stage .cm2".*?\);','',s);p.write_text(s)
p=P/'compositions/cloud.html';s=p.read_text().replace('assets/stills/cloud-detail.png','assets/stills/cloud-sponsor.png').replace('},2.75);','},5.5);').replace('},3.2);','},6);')
s=re.sub(r'tl.fromTo\("#cloud-stage \.cloud-image".*?\);','',s)
s=s.replace('window.__timelines["cloud"]=tl;',"tl.fromTo('#cloud-stage .cloud-image',{scale:1,x:0,y:0},{scale:1.22,x:-120,y:-30,duration:1.5,ease:'expo.out'},1);window.__timelines[\"cloud\"]=tl;")
s=s.replace('</style>','.cloud-image{height:100%!important;object-fit:contain;mask-image:linear-gradient(to right,black 95%,transparent)}.cloud-window{background:#111621!important}</style>');p.write_text(s)
t=0
for c in SC:c['start']=t;t+=c['duration']
assert t==179,t

p=P/'compositions/cloud.html';s=p.read_text().replace('Actual Flagsmith API · SIMULATED traffic','Flagsmith Cloud + API · SIMULATED traffic');p.write_text(s)

# Qualify the singled-out UI run with the completed-preview distribution.
p=P/'compositions/url.html';s=p.read_text().replace('One continuous run on flagsmith.com.','22.2s · this run · 19–26s typical across 8 sites (median–p90)').replace('Sped-up continuous recording · one measured run','Training set · 6/8 passed · successful-preview percentiles');p.write_text(s)
