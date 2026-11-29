# Pixel-review corrections. Static sourced numerals reveal once; focus camera follows real control coordinates.
from pathlib import Path
import json,re
# Rebuild the numeric shot without any mutable text tween or digit stack.
(P/'compositions/web.html').write_text('''<template><style>#root{position:absolute;inset:0;overflow:hidden;background:var(--ground)}.web-value{position:absolute;left:96px;top:120px;font-size:320px;line-height:1;letter-spacing:-.06em;color:var(--accent);font-weight:600}.web-label{position:absolute;left:112px;top:490px;font-size:52px;max-width:1600px}.web-rule{position:absolute;left:112px;top:620px;width:1660px;height:3px;background:var(--line);transform-origin:left}.web-avg{position:absolute;left:112px;top:690px;display:flex;gap:65px;align-items:center}.web-avg strong{font-size:140px;line-height:1;color:var(--ink)}.web-avg p{font-size:50px;max-width:900px}</style>
<div id="root" data-composition-id="web" data-width="1920" data-height="1080"><div id="web-stage" class="stage"><div id="web-value" class="web-value">95.9%</div><p class="web-label">of top homepages have detectable WCAG failures.</p><div class="web-rule"></div><div class="web-avg"><strong id="web-average">56.1</strong><p>errors per homepage, on average.</p></div><p class="source">© WebAIM · Million 2026 · webaim.org</p></div></div><script>const tl=gsap.timeline({paused:true});tl.fromTo('#web-value',{scale:1.1,opacity:0},{scale:1,opacity:1,duration:.55,ease:'expo.out'},.2);tl.fromTo('#web-stage .web-label',{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0 0 0)',duration:.6,ease:'expo.out'},.4);tl.fromTo('#web-stage .web-rule',{scaleX:0},{scaleX:1,duration:.6,ease:'expo.out'},1.25);tl.fromTo('#web-stage .web-avg',{y:70,opacity:0},{y:0,opacity:1,duration:.6,ease:'expo.out'},1.6);window.__timelines.web=tl;</script></template>''')
focus=json.loads((P/'evidence/hook-focus.json').read_text());parts=[];anim=[]
for i,e in enumerate(focus['events']):
 b=e['box'];parts.append(f'<div id="hook-ring-{i}" class="hook-ring" style="left:{b["x"]}px;top:{b["y"]}px;width:{b["width"]}px;height:{b["height"]}px" data-layout-ignore></div>')
 at=e['at'];dest=500-(b['y']+b['height']/2)*2.65
 if i:
  prev=focus['events'][i-1]['box'];previous=500-(prev['y']+prev['height']/2)*2.65
  anim.append(f'tl.fromTo("#hook-camera",{{y:{previous}}},{{y:{dest},duration:.25,ease:"expo.out",immediateRender:false}},{max(0,at-.1)});')
 anim.append(f'tl.fromTo("#hook-ring-{i}",{{opacity:0}},{{opacity:1,duration:.1}},{at});')
 if i<4:anim.append(f'tl.to("#hook-ring-{i}",{{opacity:0,duration:.1}},{at+.34});')
roles=['textbox.','textbox.','textbox.','textbox.','checkbox.'];positions=[(115,185,220),(1010,185,220),(115,435,220),(1010,435,220),(470,645,190)]
words=''.join(f'<div id="hook-word-{i}" class="hook-word" style="left:{x}px;top:{y}px;font-size:{z}px">{w}</div>' for i,(w,(x,y,z)) in enumerate(zip(roles,positions)))
first=focus['events'][0]['box'];initial=500-(first['y']+first['height']/2)*2.65
anim.insert(0,f'gsap.set("#hook-camera",{{scale:2.65,x:-730,y:{initial},transformOrigin:"0 0"}});')
for i in range(5):anim.append(f'tl.fromTo("#hook-word-{i}",{{opacity:0,scale:1.2,y:45}},{{opacity:1,scale:1,y:0,duration:.22,ease:"expo.out"}},{.2+i*.45});')
(P/'compositions/hook.html').write_text('''<template><style>#root{position:absolute;inset:0;overflow:hidden;background:var(--ground)}#hook-camera{position:absolute;left:0;top:0;width:1280px;height:720px}#hook-video{position:absolute;inset:0;width:1280px;height:720px;object-fit:fill}.hook-ring{position:absolute;border:2px solid var(--accent);border-radius:4px}.hook-dim{position:absolute;inset:0;background:var(--ground);opacity:.56;z-index:2}.hook-wall{position:absolute;inset:0;z-index:4}.hook-word{position:absolute;font-weight:600;line-height:1;letter-spacing:-.06em;white-space:nowrap;transform-origin:center}.hook-readout{position:absolute;left:96px;top:96px;z-index:7;font-size:44px;background:var(--ground);padding:12px 20px}.hook-readout span{color:var(--fail)}.source{z-index:8;background:var(--ground);padding-top:12px}</style><div id="root" data-composition-id="hook" data-width="1920" data-height="1080"><div id="hook-stage" class="stage"><div id="hook-camera"><video id="hook-video" class="clip" data-start="0" data-duration="5" data-track-index="1" src="assets/footage/hook-real.mp4" muted playsinline></video>'''+''.join(parts)+'''</div><div class="hook-dim" data-layout-ignore></div><div class="hook-wall">'''+words+'''</div><div class="hook-readout">Accessible name: <span>[empty]</span></div><p class="source">Screen-reader voice reading this page’s real accessibility tree.<br>Local demo · URL override</p></div></div><script>const tl=gsap.timeline({paused:true});'''+''.join(anim)+'''window.__timelines.hook=tl;</script></template>''')
# Short, large on-screen citations. Complete URLs, hashes and limitations remain in PROOF.md.
sources={
 'people':'WHO · Disability fact sheet · who.int',
 'six':'© WebAIM · Million 2026 · webaim.org',
 'overlays':'FTC · accessiBe order, 2025<br>EAA: June 2025 · ADA · RPwD',
 'url':'Real W3C page through the Worker',
 'vision':'Moondream · actual caption probe',
 'gate':'Guarded repair → gate → edge · diagram',
 'owner':'Actual owner controls + exported source diff',
 'drafts':'Gemini: 1 pass, 9 rejected · saved state',
 'evolve':'Template fallback · 3 recorded generations',
 'approve':'APPROVE typed by a recording harness',
 'needs':'Session needs. No diagnosis.',
 'calm':'SIMULATED inputs · real page responses',
 'privacy':'Actual consent UI · Undo · Keep always',
 'engine':'Visitor → Edge → Flagsmith → runtime',
 'delete':'No flag evaluation: fail open.<br>Local consent Undo still works.',
 'cloud':'Actual Flagsmith API · SIMULATED traffic',
 'rollout':'Actual Flagsmith allocation read-back',
 'skill':'Actual CLI run · approval harness disclosed',
 'unseen':'Private evaluation · newly introduced violations',
 'l3score':'Held-out SIMULATED traces · not real users',
 'time':'Estimated saving: 384.5min · corrected S8 run',
}
for name,label in sources.items():
 p=P/'compositions'/f'{name}.html';txt=p.read_text();txt=re.sub(r'<p class="source">.*?</p>',lambda m:'<p class="source">'+label+'</p>',txt,flags=re.S);p.write_text(txt)
css=(P/'assets/cinema.css').read_text();css+='\n.source{font-size:50px!important;line-height:1.18!important;bottom:96px!important;left:96px!important}.browser{height:550px!important}.bar span{font-size:34px!important}.tag{font-size:42px!important}\n';(P/'assets/cinema.css').write_text(css)

# End-card attribution is also legible at the source-text scale.
css=(P/'assets/cinema.css').read_text();css+='\n#end-stage .end-credit{font-size:50px!important;line-height:1.18!important;left:96px!important;bottom:96px!important}\n';(P/'assets/cinema.css').write_text(css)
# The highlight lives in the same camera plane as the actual entered glyphs.
if (P/'evidence/approve-glyphs.json').exists():
 a=json.loads((P/'evidence/approve-glyphs.json').read_text());cx,cy,cw,ch=a['crop'];gx,gy,gr,gb=a['ocrEntered']['box']
 left=(gx-cx)/cw*100;top=((gy-cy)-ch/2)/cw*100;wide=(gr-gx)/cw*100;tall=(gb-gy)/cw*100
 style=f'''#root{{position:absolute;inset:0;overflow:hidden;background:var(--ground)}}#approve-browser{{left:96px;top:360px;width:1728px;height:550px;transform-origin:center}}#approve-browser .screen{{container-type:inline-size;height:calc(100% - 42px)}}.glyph-focus{{position:absolute;z-index:30;left:{left}cqw;top:calc(50% + {top}cqw);width:{wide}cqw;height:{tall}cqw;outline:4px solid var(--accent);outline-offset:9px;border-radius:2px;pointer-events:none}}'''
 markup='''<div class="header"><h2>Only after APPROVE.</h2><p class="sub">Typed approval guards the rollout.</p></div><div class="tag">SIMULATED</div><div id="approve-browser" class="browser"><div class="bar"><i class="dot"></i><i class="dot"></i><i class="dot"></i><span>Actual command recording</span></div><div class="screen"><video id="approve-video" class="clip" data-start="0" data-duration="6" data-track-index="1" src="assets/footage/approve-glyphs.mp4" muted playsinline></video><div class="glyph-focus" data-layout-ignore></div></div></div><p class="source">APPROVE typed by a recording harness</p>'''
 anim='''const tl=gsap.timeline({paused:true});tl.fromTo('#approve-stage .header',{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0 0 0)',duration:.65,ease:'expo.out'},0);tl.fromTo('#approve-browser',{scale:.93,y:40},{scale:1,y:0,duration:.7,ease:'expo.out'},0);tl.to('#approve-stage .header',{y:-180,opacity:0,duration:.45,ease:'expo.in'},1.25);tl.to('#approve-browser',{scale:1,y:-100,duration:.7,ease:'expo.out'},1.25);tl.fromTo('#approve-stage .glyph-focus',{opacity:0},{opacity:1,duration:.3,ease:'expo.out'},2.5);tl.to('#approve-browser',{scale:1,x:0,y:-115,duration:.65,ease:'expo.inOut'},3.3);window.__timelines.approve=tl;'''
 (P/'compositions/approve.html').write_text('<template><style>'+style+'</style><div id="root" data-composition-id="approve" data-width="1920" data-height="1080"><div id="approve-stage" class="stage">'+markup+'</div></div><script>'+anim+'</script></template>')
# Three real, separately scoped responses; do not imply overload freezes a timer.
if (P/'assets/footage/timer-tight.mp4').exists() and (P/'assets/footage/motor-tight.mp4').exists():
 p=P/'compositions/calm.html';txt=p.read_text();txt=txt.replace('data-duration="8" data-track-index="1" src="assets/footage/calm-tight.mp4"','data-duration="3" data-track-index="1" src="assets/footage/calm-tight.mp4"')
 media='<video id="calm-timer" class="clip" data-start="3" data-duration="3.5" data-track-index="1" src="assets/footage/timer-tight.mp4" muted playsinline></video><video id="calm-motor" class="clip" data-start="6.5" data-duration="3.5" data-track-index="1" src="assets/footage/motor-tight.mp4" muted playsinline></video>'
 txt=txt.replace('</video></div></div>', '</video>'+media+'</div></div>',1)
 labels='';motion=''
 for n,(at,dur,label) in enumerate([(1.8,1.2,'One step.'),(3,3.5,'More time.'),(6.5,3.5,'Bigger targets.')]):
  labels+=f'<div class="clip" data-start="{at}" data-duration="{dur}" data-track-index="3"><p class="calm-mode cm{n}">{label}</p></div>'
  motion+=f'tl.fromTo("#calm-stage .cm{n}",{{y:50,opacity:0}},{{y:0,opacity:1,duration:.35,ease:"expo.out"}},{at});'
 txt=txt.replace('<p class="source">',labels+'<p class="source">',1).replace('</style>','.calm-mode{position:absolute;left:96px;top:96px;font-size:72px;line-height:1;font-weight:600;letter-spacing:-.05em}</style>')
 txt=txt.replace('window.__timelines["calm"]=tl;',motion+'window.__timelines["calm"]=tl;');p.write_text(txt)
# The transcript describes what the final picture actually shows.
descriptions={
 'hook':'Real checkout focus run, enlarged so each unnamed control fills the frame. Four textbox role words and a checkbox word build over it. Accessible-name readout is empty. Exact role speech is synthesized, not VoiceOver.',
 'web':'The sourced values95.9% and56.1 reveal once and hold; there is no running numeric text tween.',
 'approve':'Actual whole-line terminal excerpt: Type APPROVE1739, then APPROVE1739. Highlight follows the exact entered glyph bounds. A recording harness stands in for the human approver.',
 'calm':'Three separately recorded responses to SIMULATED inputs: one-step form, actual Flagsmith-evaluated timer pause, then Bootstrap targets growing. Waiting in the motor clip is sped up. Host-specific timeout support is not a universal extension of remote deadlines.',
 'owner':'Actual owner controls, then an exact source-diff excerpt: an input gains an accessible Email address label.'
}
for item in SC:
 if item['id'] in descriptions:item['description']=descriptions[item['id']]

# Explain the only speed change, outside the product capture.
p=P/'compositions/calm.html';txt=p.read_text();note='<div class="clip" data-start="6.5" data-duration="3.5" data-track-index="4"><p style="position:absolute;left:96px;top:850px;font-size:44px">Bootstrap · waiting sped up</p></div>';txt=txt.replace('<p class="source">',note+'<p class="source">',1);p.write_text(txt)
