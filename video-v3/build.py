"""Derive v3 from frozen v2 scene HTML without executing a v2 generator."""
from pathlib import Path
import json,re,html,shutil
P=Path(__file__).resolve().parent;frozen=json.loads((P/'evidence/v2-source.json').read_text());plan=json.loads((P/'timeline.json').read_text());old={c['id']:c for c in frozen['timeline']}
chapters=['The problem','Fix any page','Evolve what works','Adapt to the person','Never average anyone away','Proof']
# Picture is framed below the signposts. Reserve a separate subtitle band.
extra='''#root{transform:translate(172.8px,90px) scale(.82);transform-origin:top left;width:1920px;height:1080px}.source{bottom:90px!important}.v2-note{bottom:80px!important;font-size:49px!important;line-height:1.15!important}'''
for c in plan:
 s=frozen['scenes'][c['id']]
 # Preserve the hook and meaning composition pixels and source clock exactly.
 if c['id'] not in ['hook','meaning']:
  s=s.replace('</style>',extra+'</style>',1)
  # Existing footage remains at its original speed. Longer narration causes a declared final-frame hold.
  # Native sub-clips keep their authored changes (Persona, Guardrail) and continue to display.
  delta=c['duration']-old[c['id']]['duration']
  def extend(m):
   start=float(m[1]);dur=float(m[2]);end=start+dur
   if abs(end-old[c['id']]['duration'])<.05:return f'data-start="{start}" data-duration="{round(dur+delta,3)}"'
   return m[0]
  s=re.sub(r'data-start="([\d.]+)" data-duration="([\d.]+)"',extend,s)
  s=s.replace('Every A/B test picks<br>the average winner.','An average can<br>hide exclusion.').replace('Disabled users<br><span class="fail">get averaged away.</span>','Check each need.')
 if c['id']=='drafts':
  s=s.replace('</style>', '.draft-card p{font-size:40px!important}'+ '</style>',1)
  s=s.replace('</style>', '.evolution-loop{position:absolute;left:192px;top:315px;font-size:42px;color:var(--accent)}'+ '</style>',1)
  s=s.replace('<p class="source">','<p class="evolution-loop">Test → combine → change · schematic</p><p class="source">',1)
 if c['id']=='engine':s=s.replace('</style>','.engine-node span{font-size:40px!important}</style>',1)
 if c['id']=='guard-score':s=s.replace('</style>','.guard-detail>p{font-size:35px!important}.guard-establish{top:100px!important;height:820px!important}.guard-establish img{object-fit:contain}</style>',1)
 if c['id']=='guard-native':s=s.replace('</style>','.guard-native-window{height:650px!important}</style>',1)
 if c['id'] in ['calm','skill']:s=s.replace('</style>',f'#{c["id"]}-browser'+ '{height:580px!important}</style>',1)
 if c['id']=='skill':s=s.replace('</style>','#skill-browser{height:500px!important}</style>',1)
 if c['id']=='calm':s=s.replace('window.__timelines["calm"]=tl;', 'tl.set("#calm-stage .header",{opacity:0},1.75);window.__timelines["calm"]=tl;')
 if c['id']=='meaning':s=s.replace('class="meaning hero"','class="meaning hero" data-hold')
 if c['id']=='cloud':s=s.replace('class="api-panel"','class="api-panel" data-hold')
 count=[0]
 def stable(m):
  tag=m[0]
  if ' id=' in tag:return tag
  count[0]+=1;return tag[:-1]+f' id="{c["id"]}-timed-{count[0]}">'
 s=re.sub(r'<[a-z]+\b[^>]*data-start=\"[^>]+>',stable,s)
 (P/'compositions'/(c['id']+'.html')).write_text(s)
# Clear static captions, transparent backing; retain wipe registry as editorial style reference.
o=['<template><style>#root{position:absolute;inset:0;pointer-events:none;color:var(--ink)}.chapter{position:absolute;left:192px;top:35px;right:auto;bottom:auto;font-size:34px;letter-spacing:.015em;color:var(--accent);background:#0A0A0Fee;padding:4px 10px;border-radius:6px}.explain{position:absolute;left:192px;right:192px;top:88px;bottom:auto;font-size:42px;line-height:1.15}.subtitle{position:absolute;left:192px;right:192px;top:926px;bottom:auto;font-size:44px;line-height:1.16;text-align:center}.subtitle span{background:#0a0a0ff5;padding:8px 18px;box-decoration-break:clone}</style><div id="root" data-composition-id="clarity" data-width="1920" data-height="1080">']
# Adjacent scenes share the persistent chapter label, no flickering repeat.
for n,title in enumerate(chapters,1):
 group=[c for c in plan if c['chapter']==n];start=group[0]['start'];end=group[-1]['start']+group[-1]['duration']
 o.append(f'<p id="chapter-{n}" class="clip chapter" data-start="{start}" data-duration="{end-start}" data-track-index="1">{n} · {title}</p>')
for c in plan:
 if c['caption'] and c['id'] not in ['hook','meaning']:
  o.append(f'<p id="explain-{c["id"]}" class="clip explain" data-start="{c["start"]}" data-duration="{c["duration"]}" data-track-index="2">{html.escape(c["caption"])}</p>')
for i,c in enumerate(json.loads((P/'captions.json').read_text())):
 # Original hook already has exact-role burned-in copy; do not obscure it.
 if c['start']<10:continue
 o.append(f'<p id="subtitle-{i}" class="clip subtitle" data-start="{c["start"]}" data-duration="{c["end"]-c["start"]}" data-track-index="3"><span>{html.escape(c["text"])}</span></p>')
o.append('</div><script>window.__timelines.clarity=gsap.timeline({paused:true});</script></template>');(P/'compositions/clarity.html').write_text(''.join(o))
dur=round(max(c['start']+c['duration'] for c in plan),3)
root=f'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="assets/tokens.css"><link rel="stylesheet" href="assets/cinema.css"><script src="assets/gsap.min.js"></script><style>.clip{{position:absolute;inset:0}}[data-composition-src]{{inset:0}}#lift-v3{{position:absolute;inset:0}}</style></head><body><div id="lift-v3" data-composition-id="lift-v3" data-start="0" data-duration="{dur}" data-width="1920" data-height="1080" data-fps="30"><script>window.__timelines={{}};window.__timelines["lift-v3"]=gsap.timeline({{paused:true}});</script>'
for c in plan:root+=f'<div id="{c["id"]}" class="clip" data-composition-id="{c["id"]}" data-composition-src="compositions/{c["id"]}.html" data-start="{c["start"]}" data-duration="{c["duration"]}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>'
root+=f'<div id="clarity" class="clip" data-composition-id="clarity" data-composition-src="compositions/clarity.html" data-start="0" data-duration="{dur}" data-track-index="5" data-track-kind="captions" data-width="1920" data-height="1080"></div><audio id="narrated-mix" src="assets/audio/mix-v3.m4a" data-start="0" data-duration="{dur}"></audio></div></body></html>'
(P/'index.html').write_text(root);print('Built v3',dur)
