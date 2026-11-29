# Appended by build.py after the master.
import re
# One standalone HTML entry per track.
MASTER=list(SC)
(P/'edits').mkdir(exist_ok=True)
for track,title,sub in [
 ('t1','Did the repair help?','T1 · Real experiment, real events, honest uncertainty.'),
 ('t2','Let the agent do the legwork.','T2 · AI proposes. A human approves.'),
 ('t3','Run the engine yourself.','T3 · Open-source Flagsmith, reusable integration.'),
 ('t4','One skill. The whole experiment.','T4 · Official CLI, guarded rollout, cleanup.')]:
 scene(track+'-title',0,5,'<h1 class="cut-title hero">'+title+'</h1><p class="cut-sub">'+sub+'</p>',enter(track+'-title'),'.cut-title{position:absolute;left:192px;top:250px;width:1510px;font-size:134px;line-height:1.1}.cut-sub{position:absolute;left:192px;top:680px;width:1500px;font-size:50px;color:var(--accent)}',desc=title+' '+sub)
# Freshly re-cropped excerpts remain source recordings, no invented terminal state.
footage('selfhost-cut',0,6,'Self-hosted Flagsmith. One local stack.','selfhost','Reusable client, dashboard and Worker starter.','Recorded local bootstrap · own scratch stack at capture time.')
footage('flag-cut',0,8,'Change the flag. Change the page.','flag','Same visitor. Real SDK evaluation.','Recorded self-hosted flag read · no synthetic UI.')
footage('skill-command-cut',0,6,'The skill drives the official CLI.','skill-command','Dry-run first. Guard remote changes.','Actual command recording · waits trimmed.')
footage('skill-gate-cut',0,8,'A failed gate gets no traffic.','skill','Safety gate before experiment exposure.','Actual CLI run · deliberately bad canary rejected.',True)
footage('skill-results-cut',0,8,'Events in. Uncertainty out.','skill-results','Real Flagsmith events. Simulated visitors.','Actual CLI results · sample floors enforced.',True)
footage('skill-approve-cut',0,6,'APPROVE. Roll out. Clean up.','skill-approve','Typed approval gates changes to allocation.','Actual run · approval harness stands in for a person.',True)
if (P/'assets/footage/cut-skill-cleanup.mp4').exists():
 footage('skill-cleanup-cut',0,4,'Only its own stale flag.','cut-skill-cleanup','Cleanup stays scoped.','Actual recorded own-flag cleanup.',True)
# Same large-framing language for the track-specific genuine excerpts.
cut_copy={
 'selfhost-cut':('Your Flagsmith. Your stack.','Reusable SDK + edge integration.','Actual Docker bootstrap · self-hosted Flagsmith'),
 'flag-cut':('Flip the flag. Watch it change.','Same visitor. Same page.','Actual self-hosted flag evaluation'),
 'skill-command-cut':('An agent. The official CLI.','Dry-run first.','Actual official CLI recording · waits trimmed'),
 'skill-gate-cut':('No gate pass. No traffic.','Bad canary rejected.','Actual rejected canary · no exposure'),
 'skill-results-cut':('Events in. Belief out.','Real Flagsmith. Simulated visitors.','Actual CLI results · SIMULATED visitors'),
 'skill-approve-cut':('Approve. Roll out.','Typed approval guards remote changes.','Recording harness types approval'),
 'skill-cleanup-cut':('Only its own stale flag.','Cleanup stays scoped.','Actual own-flag cleanup · recorded receipt')
}
for name,(title,sub,note) in cut_copy.items():
 p=P/'compositions'/f'{name}.html';s=p.read_text();s=re.sub(r'<h2>.*?</h2>','<h2>'+title+'</h2>',s,flags=re.S);s=re.sub(r'<p class="sub">.*?</p>','<p class="sub">'+sub+'</p>',s,flags=re.S);s=re.sub(r'<p class="source">.*?</p>','<p class="source">'+note+'</p>',s,flags=re.S)
 s=s.replace('</style>',f'#{name}-stage #{name}-browser{{left:96px!important;top:400px!important;width:1728px!important;height:500px!important}}.screen video{{object-fit:contain}}.header h2{{font-size:112px!important}}'+ '</style>')
 s=s.replace(f'window.__timelines["{name}"]=tl;',f'tl.to("#{name}-stage .header",{{y:-180,opacity:0,duration:.45,ease:"expo.in"}},2.5);tl.to("#{name}-browser",{{y:-90,duration:.7,ease:"expo.out"}},2.5);window.__timelines["{name}"]=tl;')
 p.write_text(s)
if (P/'assets/footage/cut-skill-cleanup.mp4').exists():
 for name,asset in [('selfhost-cut','cut-selfhost'),('flag-cut','cut-flag'),('skill-command-cut','cut-skill-command'),('skill-gate-cut','cut-skill-gate'),('skill-results-cut','cut-skill-results'),('skill-approve-cut','skill-approval-line')]:
  p=P/'compositions'/f'{name}.html';s=p.read_text();s=re.sub(r'src="assets/footage/[^"]+"',f'src="assets/footage/{asset}.mp4"',s);p.write_text(s)
# Two declared source excerpts: actual allocation, then the same visitor's page.
if (P/'assets/footage/cut-flag-page.mp4').exists():
 p=P/'compositions/flag-cut.html';s=p.read_text();s=s.replace('data-duration="8" data-track-index="1" src="assets/footage/cut-flag.mp4"','data-duration="3.5" data-track-index="1" src="assets/footage/cut-flag-allocation.mp4"')
 s=s.replace('</video></div></div>','</video><video id="flag-cut-page" class="clip" data-start="3.5" data-duration="4.5" data-track-index="2" src="assets/footage/cut-flag-page.mp4" muted playsinline></video></div></div>')
 s=s.replace('</style>','#flag-cut-stage #flag-cut-page{object-fit:cover;object-position:center 30%}.screen video{mask-image:linear-gradient(to right,black 97%,transparent)}'+ '</style>')
 s=s.replace('Actual self-hosted flag evaluation','Actual self-hosted flag → same visitor · excerpts')
 s=s.replace('<div class="header">','<div class="tag">SIMULATED</div><div class="header">');p.write_text(s)
# Readable, exact native detail excerpts; these are crops, not reconstructed UI.
for name,asset,note,at in [('skill-gate-cut','skill-rejected.png','Actual served-page canary REJECT · recorded42s',2.5),('skill-results-cut','skill-uncertainty.png','200 SIMULATED identities · wide credible interval',2.5)]:
 p=P/'compositions'/f'{name}.html';s=p.read_text();s=s.replace('</style>',f'.detail-crop{{position:absolute;left:96px;top:340px;width:1728px;height:560px;background:#151922;overflow:hidden;border-radius:16px;display:flex;align-items:center;justify-content:center}}.detail-crop img{{width:100%;height:100%;object-fit:contain}}'+ '</style>')
 s=s.replace('<p class="source">','<div class="detail-crop"><img src="assets/stills/'+asset+'" alt="Exact native recorded detail"></div><p class="source">');s=re.sub(r'<p class="source">.*?</p>','<p class="source">'+note+'</p>',s,flags=re.S)
 s=s.replace(f'window.__timelines["{name}"]=tl;',f'tl.to("#{name}-browser",{{opacity:0,duration:.25}},2.5);tl.fromTo("#{name}-stage .detail-crop",{{opacity:0,y:35}},{{opacity:1,y:0,duration:.5,ease:"expo.out"}},2.5);tl.fromTo("#{name}-stage .detail-crop img",{{scale:.96}},{{scale:1,duration:2,ease:"power2.out"}},3);window.__timelines["{name}"]=tl;');p.write_text(s)
for c in SC:
 if c['id']=='skill-results-cut':c['description']='Actual CLI simulated event count, then native completed experiment5 Results. Two hundred SIMULATED identities. Treatment model belief greater than99percent; relative lift277percent with a wide95percent credible interval121.1to432.8percent. This is a completed-run excerpt before revisiting its approval prompt; not human conversion evidence.'
byid={x['id']:x for x in SC}
orders={
 't1':['hook','t1-title','gate','cloud','guard-hook','guard-score','guard-approval','guard-native','guard-route','rollout','honest','end'],
 't2':['hook','t2-title','url','live','persona','guard-hook','guard-score','guard-approval','guard-native','guard-route','honest','end'],
 't3':['hook','t3-title','engine','delete','selfhost-cut','flag-cut','calm','privacy','honest','end'],
 't4':['hook','t4-title','skill-command-cut','skill-gate-cut','skill-results-cut','skill-approve-cut','skill-cleanup-cut','honest','end']}
for name,order in orders.items():
 clips=[];t=0
 for id in order:
  item=dict(byid[id]);item['start']=t;clips.append(item);t+=item['duration']
 root(clips,t,'edits/'+name+'.html',audio='mix-'+name+'.m4a')
 # These entries live below the project root. Explicit relative references keep them portable.
 entry=P/'edits'/f'{name}.html';text=entry.read_text().replace('href="assets/','href="../assets/').replace('src="assets/','src="../assets/').replace('src="compositions/','src="../compositions/');entry.write_text(text)
 (P/'edits'/f'{name}.json').write_text(json.dumps({'name':name,'duration':t,'clips':clips},indent=2)+'\n')
SC=MASTER
