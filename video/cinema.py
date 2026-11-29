# Captain-reviewed cinema pass: frame-filling crops, real camera moves and a shared focus-plane transition.
import re
# Finish v1 only from existing proof; pending features live in v2-slots.json.
SC[:]=[x for x in SC if x['id']!='judges']
t=0
for item in SC:
 if item['id']=='url':item['duration']=5
 if item['id']=='owner':item['duration']=6
 if item['id']=='needs':item['duration']=6
 if item['id']=='calm':item['duration']=10
 item['start']=t;t+=item['duration']
for item in SC:
 file=P/'compositions'/f'{item["id"]}.html';txt=file.read_text()
 if item['id']=='url':txt=txt.replace('S11 TIMED PREVIEW SLOT · awaiting footage. Actual fallback Worker capture.','Real W3C page through the Worker · live recording.').replace('data-duration="6"','data-duration="5"')
 if item['id']=='owner':txt=txt.replace('data-duration="4"','data-duration="6"').replace('.source-patch{position:absolute;', '.source-patch{z-index:30;position:absolute;')
 # Actual-sized titles; compact copy frees the frame for the recorded action.
 replacements={
 'url':('Start with your URL.','Your URL. Repaired.'),
 'vision':('From “image” to useful words.','Give the image a name.'),
 'gate':('The gate comes before traffic.','No gate pass. No traffic.'),
 'repair':('Same page. Now it has names.','Same page. Now named.'),
 'owner':('You approve. You can undo.','You decide. Keep Undo.'),
 'drafts':('Ten drafts. One passes.','Ten drafts. One passes.'),
 'evolve':('Test. Cross. Mutate. Repeat.','Test. Cross. Mutate. Repeat.'),
 'approve':('An agent proposes. A person approves.','Only after APPROVE.'),
 'needs':('Respond to the barrier.','Different needs. Real control.'),
 'calm':('Make room for the task.','Make room.'),
 'engine':('Flagsmith is the engine.','Flagsmith is the engine.'),
 'cloud':('A real experiment. Real uncertainty.','Real experiment. Real uncertainty.'),
 'rollout':('Roll out the winner. Keep Undo.','Winner allocation.'),
 'skill':('Open source. Agent operated.','Open source. Agent operated.'),
 'unseen':('Safer on sites never seen before.','Safer on unseen sites.'),
 'l3score':('Better at noticing the need.','Notice the need.'),
 'time':('Less manual work. Measured wall time.','Less work. Measured time.'),
 }
 if item['id'] in replacements:
  a,b=replacements[item['id']];txt=txt.replace(a,b)
 file.write_text(txt)
# Existing original source crops; the real line/control is the hero, not the window chrome.
for id,asset in [('approve','approve-tight'),('calm','calm-tight'),('owner','owner-tight'),('skill','skill-tight'),('url','scan-tight')]:
 p=P/'compositions'/f'{id}.html';txt=p.read_text()
 names={'approve':'human-approve','calm':'calm','owner':'approve-owner','skill':'skill-approve','url':'scan'}
 txt=txt.replace('assets/footage/'+names[id]+'.mp4','assets/footage/'+asset+'.mp4')
 # Frame establishes, then dives into the action. Header gives way on the same beat.
 txt=txt.replace('</style>',f'#{id}-browser{{left:96px!important;top:320px!important;width:1728px!important;height:610px!important;border-radius:14px;transform-origin:50% 50%;background:'+('#F4F0E5' if id in ['calm','owner','url'] else '#10131C')+'}.screen video{object-fit:contain}.bar{height:42px}.screen{height:calc(100% - 42px)}.header h2{font-size:124px!important}.header{top:65px!important;left:96px!important}.sub{font-size:46px!important}'+('</style>'))
 anim=f'tl.to("#{id}-stage .header",{{y:-180,opacity:0,duration:.45,ease:"expo.in"}},1.25);tl.to("#{id}-browser",{{scale:1.08,y:-120,duration:.7,ease:"expo.out"}},1.25);tl.to("#{id}-browser",{{scale:1.13,x:-45,duration:.65,ease:"expo.inOut"}},{item["duration"]-1 if False else 3.3});'
 if id=='owner':anim=anim.replace('},3.3);','},4.8);')
 txt=txt.replace(f'window.__timelines["{id}"]=tl;',anim+f'window.__timelines["{id}"]=tl;')
 p.write_text(txt)
# A focus ring on the actual typed approval, not a synthetic terminal.
p=P/'compositions/approve.html';txt=p.read_text().replace('<p class="source">','<div class="approval-focus" data-layout-ignore></div><p class="source">',1)
txt=txt.replace('</style>','.approval-focus{position:absolute;z-index:20;left:128px;top:480px;width:650px;height:100px;border:5px solid var(--accent);border-radius:10px}</style>')
txt=txt.replace('window.__timelines["approve"]=tl;','tl.fromTo("#approve-stage .approval-focus",{opacity:0,scale:.92},{opacity:1,scale:1,duration:.4,ease:"expo.out"},2.3);window.__timelines["approve"]=tl;')
p.write_text(txt)
# No garbled wheel: GSAP interpolates a single clean numeric text value.
p=P/'compositions/web.html';txt=p.read_text();a=txt.index('<h1>');b=txt.index('</h1>',a)
txt=txt[:a]+'<h1 class="web-numeric"><span id="web-count" class="accent">95.9</span><span class="accent">%</span></h1>'+txt[b+5:]
txt=re.sub(r'document.querySelectorAll\("#web-stage \.number-stack"\).*?\);window.__timelines', 'window.__timelines',txt,flags=re.S)
txt=txt.replace('window.__timelines["web"]=tl;','tl.fromTo("#web-count",{textContent:0},{textContent:95.9,snap:{textContent:.1},duration:1.1,ease:"expo.out"},.3);window.__timelines["web"]=tl;')
txt=txt.replace('font-size:248px','font-size:320px').replace('top:175px','top:110px')
p.write_text(txt)
# Cold-open words build a frame-filling wall on the half-second grid.
p=P/'compositions/hook.html';txt=p.read_text();a=txt.index('<div class="hook-center">');b=txt.index('<p class="source">',a)
roles=['textbox.','textbox.','textbox.','textbox.','checkbox.']
positions=[(115,150,220),(1010,150,220),(115,425,220),(1010,425,220),(470,690,250)]
markup='<div class="noise-wall">'
for i,(word,(x,y,sz)) in enumerate(zip(roles,positions)):
 markup+=f'<div id="noise-{i}" class="noise-word" style="left:{x}px;top:{y}px;font-size:{sz}px">{word}</div>'
markup+='</div>'
txt=txt[:a]+markup+txt[b:]
a=txt.index('<script>');txt=txt[:a]+'''<script>const tl=gsap.timeline({paused:true});
for(let i=0;i<5;i++){const at=.2+i*.45;tl.fromTo('#noise-'+i,{scale:1.25,opacity:0,y:50},{scale:1,opacity:1,y:0,duration:.25,ease:'expo.out'},at);if(i>0)tl.to('#noise-'+(i-1),{opacity:.38,duration:.25},at);}
tl.to('#hook-stage .noise-wall',{scale:1.02,x:-10,duration:1.1,ease:'expo.out'},3.4);
window.__timelines.hook=tl;</script></template>'''
txt=txt.replace('</style>','.noise-wall{position:absolute;inset:0;transform-origin:center}.noise-word{position:absolute;font-weight:600;line-height:1;letter-spacing:-.06em;white-space:nowrap;transform-origin:center}.source{z-index:25;background:var(--ground);padding-top:14px}</style>')
p.write_text(txt)
# Move the highlighted figure earlier so "1 in 6" has a proper hold.
p=P/'compositions/people.html';txt=p.read_text().replace('duration:.6,ease:"expo.out"},2);','duration:.6,ease:"expo.out"},.9);').replace('duration:.6,ease:"expo.out"},2);','duration:.6,ease:"expo.out"},1.1);');p.write_text(txt)
# Real allocation read-back, tightly cropped to the control that matters.
p=P/'compositions/rollout.html';txt=p.read_text().replace('allocation-detail.png','allocation-weight.png').replace('width:1536px','width:1728px').replace('left:192px','left:96px').replace('height:600px','height:520px').replace('top:300px','top:350px')
txt=txt.replace('window.__timelines["rollout"]=tl;','tl.fromTo("#rollout-stage .allocation-window img",{scale:1.05,x:0},{scale:1.25,x:-80,duration:1.2,ease:"expo.out"},1);window.__timelines["rollout"]=tl;')
p.write_text(txt)
# Global typography, source text and hero cards use the actual 1080p pixel grid.
css=(P/'assets/tokens.css').read_text()
css+='\n.header h2{font-size:112px;line-height:1.03;letter-spacing:-.055em}.header{left:96px;top:74px;max-width:1728px}.sub{font-size:46px}.source{font-size:32px;bottom:55px;left:96px;max-width:1728px}.tag{font-size:36px;right:96px;top:26px}.eyebrow{font-size:36px}.hero{letter-spacing:-.055em}\n'
(P/'assets/cinema.css').write_text(css)
(P/'v2-slots.json').write_text(json.dumps({'status':'No unverified features in v1','inserts':[{'id':'s11-preview','replace':'url','duration':'8–12s','requires':'Measured latency JSON plus real preview clip; only then draw ticker'},{'id':'s11-hear','replace':'hook/repair audio','requires':'Exact tree + audio provenance, same page before/after'},{'id':'s11-judges','replace':'unseen or roadmap','duration':'6–10s','requires':'Read-only real site runs; name only verified sites'},{'id':'s12-panel','replace':'needs + part of roadmap','duration':'12–16s','requires':'Per-persona actual traces/videos; persistent SIMULATED label; no invented counts'},{'id':'s13-guardrail','replace':'evolve + delete + legacy track overview','duration':'12–18s','requires':'Real per-need scorecard, guarded typed APPROVE and Flagsmith segment write/read-back'}],'lengthRule':'Re-cut under180s; replace legacy exposition rather than append every feature'},indent=2)+'\n')
# The cold open shows the real product in the first ten seconds, with a real focus run.
p=P/'compositions/hook.html';txt=p.read_text()
clip='<video id="hook-real" class="clip" data-start="0" data-duration="5" data-track-index="1" src="assets/footage/hook-real.mp4" muted playsinline></video><div class="hook-dim" data-layout-ignore></div>'
txt=txt.replace('<div class="noise-wall">',clip+'<div class="noise-wall">')
focus=json.loads((P/'evidence/hook-focus.json').read_text());marks='';motion=''
for i,e in enumerate(focus['events']):
 b=e['box'];x=b['x']*1.5;y=b['y']*1.5;w=b['width']*1.5;h=b['height']*1.5
 marks+=f'<div id="ax-focus-{i}" class="ax-focus" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px" data-layout-ignore></div>'
 at=e['at'];motion+=f'tl.fromTo("#ax-focus-{i}",{{opacity:0,scale:1.06}},{{opacity:1,scale:1,duration:.14,ease:"expo.out"}},{at});'
 if i<4:motion+=f'tl.to("#ax-focus-{i}",{{opacity:0,duration:.12,ease:"expo.in"}},{at+.34});'
txt=txt.replace('<div class="noise-wall">',marks+'<div class="ax-readout">Accessible name: <span>[empty]</span></div><div class="noise-wall">')
txt=txt.replace('</style>','#hook-real{position:absolute;inset:0;width:1920px;height:1080px;object-fit:cover}.hook-dim{position:absolute;inset:0;background:#0A0A0F;opacity:.64;z-index:2}.noise-wall{z-index:5}.ax-focus{position:absolute;border:5px solid var(--accent);border-radius:7px;z-index:4;box-shadow:0 0 0 9px #c8ff3d22}.ax-readout{position:absolute;left:96px;bottom:180px;z-index:8;background:var(--ground);padding:16px 28px;font-size:45px}.ax-readout span{color:var(--fail)}</style>')
txt=txt.replace('window.__timelines.hook=tl;',motion+'window.__timelines.hook=tl;')
txt=txt.replace('top:690px','top:625px').replace('font-size:250px','font-size:230px')
p.write_text(txt)
# A much larger type scale makes the sentence the shot.
css=(P/'assets/cinema.css').read_text()
css+='''
#people-stage .header h1{font-size:200px!important;max-width:1728px}#people-stage .people-line{font-size:82px!important}
#meaning-stage .meaning{font-size:132px!important;left:150px!important;top:235px!important}
#overlays-stage .overlay-title{font-size:145px!important;left:140px!important;top:255px!important}
#delete-stage .delete-title{font-size:160px!important;left:140px!important;top:200px!important}
#six-stage .header h1{font-size:150px!important}#six-stage .six-item{font-size:60px!important}
#next-stage .next-word{font-size:125px!important}
'''
(P/'assets/cinema.css').write_text(css)

# Let the actual image and its useful words fill the frame.
p=P/'compositions/vision.html';txt=p.read_text().replace('left:192px;top:390px;width:420px;height:420px','left:96px;top:280px;width:640px;height:640px').replace('left:670px;top:530px','left:765px;top:550px').replace('width="350" height="100"','width="110" height="100"').replace('left:1090px;top:480px','left:960px;top:470px;width:840px').replace('.vision-result p{font-size:51px;','.vision-result p{font-size:67px;');p.write_text(txt)
# Keep every authored label inside the96px safe margin.
css=(P/'assets/cinema.css').read_text()
css+='''
.source{bottom:96px!important;left:96px!important;font-size:32px!important;max-width:1728px}
.tag{top:96px!important;right:96px!important;font-size:36px!important}
.stage:has(>.tag) .header{top:150px!important}
.stage:has(>.tag) .cloud-window,.stage:has(>.tag) .api-panel{top:370px!important;height:530px!important}
.browser{top:360px!important;height:570px!important}
'''
(P/'assets/cinema.css').write_text(css)
p=P/'compositions/hook.html';txt=p.read_text().replace('opacity:.38,duration:.25','opacity:.82,duration:.25').replace('top:625px;font-size:230px','top:570px;font-size:180px').replace('bottom:180px;z-index:8','bottom:200px;z-index:8');p.write_text(txt)
