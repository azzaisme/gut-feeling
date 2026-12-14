import {defs,dist,get} from './sim.ts'
import {regions,guilds} from './campaign.ts'
import {sites,deposits,ecosystem,genes,paths,routine,routines,hazards,contract,research,graft,breed,upgradeLine,route,launch,discover} from './ecology.ts'
const tabs=['Host','Fieldwork','Strains','Research','Freight','Mastery']
const tab=['host','survey','lab','science','cargo','mastery']
const round=Math.round
const action=(cmd,text,id=0,active=false,disabled=false)=>'<button class="ecoBtn '+(active?'chosen':'')+'" data-cmd="'+cmd+'" data-id="'+id+'" '+(disabled?'disabled':'')+'>'+text+'</button>'
const meter=(v,col='#b4f58c')=>'<div class="ecoBar"><i style="width:'+Math.max(0,Math.min(100,v))+'%;background:'+col+'"></i></div>'
const grid=items=>'<div class="ecoGrid">'+items.join('')+'</div>'
const card=(head,body,foot='',image='')=>'<section class="ecoTile">'+(image?'<img src="'+image+'" alt="">':'')+'<h3>'+head+'</h3><p>'+body+'</p>'+foot+'</section>'
export function biomeUI({campaign,player,icons,dialog,resume,save,tone,refresh,say,scanner}){
 let selected=0,origin=0,choices=[],donors=[]
 return function handle(cmd,id){
  if(!tab.includes(cmd)&&!['track','collect','fund','graft','cross','outbox','ship','priority','stoproute','lift','challenge','purge','wild'].includes(cmd))return false
  const c=campaign(),e=ecosystem(c),z=c.zones[c.at],p=player(),images=icons()
  const colonies=z.nodes.filter(n=>defs[n.kind].yield),stores=z.nodes.filter(n=>defs[n.kind].storage)
  const name=n=>defs[n.kind].name+' #'+n.id
  let page=cmd,feedback=''
  function commit(ok,go,success){
   if(ok){
    if(c.trial!==null)c.interventions++
    const line={collect:'isolate',cross:'crossbreed',graft:'crossbreed',ship:'freight'}[cmd]
    if(line)say(line)
    tone(515);save()
   }
   feedback=ok?success:'Unavailable. Check the requirements and your biomass.'
   page=go
  }
  if(cmd==='track'){
   const a=sites[id]
   if(!a||a.region!==c.at||e.found.includes(id))return true
   e.track=e.track===id?-1:id
   if(e.track!==-1){p.yaw=Math.atan2(p.x-a.x,p.z-a.z);p.pitch=-.06}
   scanner();resume();save();return true
  }
  if(cmd==='collect'){
   const a=sites[id]
   commit(discover(c,p,id),'survey',a.story+' '+genes[a.gene][0]+' banked. +2 insight and +'+(e.rank[1]?16:8)+' biomass.')
  }
  if(cmd==='fund')commit(research(c,id),'science','Research complete. Your districts share the benefit.')
  if(cmd==='lab'&&id)selected=id
  if(cmd==='graft'){
   const a=get(z,selected)
   commit(graft(c,a,id),'lab','Graft accepted. The next meal uses this trait.')
   if(id===6&&a.kind==='protein')feedback='Protein guilds produce their own waste. Choose a Generalist or Fibre guild.'
   else if(!a.traits?.includes(id)&&a.traits?.includes(6))feedback='Disconnect waste and enzyme lines before replacing Scavenger.'
  }
  if(cmd==='cross')commit(breed(c,get(z,selected),donors[id]),'lab','Hybrid cultured. The donor remains intact.')
  if(cmd==='outbox'){origin=id;page='cargo'}
  if(cmd==='ship'){
   const choice=choices[id]
   commit(choice&&route(c,c.at,origin,choice.i,choice.n.id),'cargo','Freight line connected.')
  }
  if(cmd==='priority'){const r=e.routes[id];r.priority=(r.priority+1)%3;save();page='cargo'}
  if(cmd==='stoproute'){e.routes.splice(id,1);save();page='cargo'}
  if(cmd==='lift'){
   const ok=upgradeLine(z,z.links.find(l=>l.id===id))
   if(ok)refresh()
   commit(ok,'cargo','Raised above the pulse zone. Reclaiming the line returns the upgrade cost.')
  }
  if(cmd==='challenge'){
   if(launch(c)){save();resume();say("overtime");tone(360);return true}
   page='mastery'
  }
  if(cmd==='purge'||cmd==='wild'){
   const ok=z.wild?.size>=10&&z.bio>=5
   if(ok){
    z.bio-=5
    if(cmd==='wild'){
     const gene={colony:0,protein:3,fibre:6}[z.wild.kind]
     if(!e.genes.includes(gene))e.genes.push(gene)
     z.wild.size-=10
    }else z.wild.size=Math.max(0,z.wild.size-45)
   }
   commit(ok,'host',cmd==='wild'?'Wild strain isolated in the gene bank.':'Wild growth cleared.')
  }
  const intro='<div class="ecoMeta"><b>'+regions[c.at]+'</b><span>'+Math.floor(z.bio)+' biomass</span><span>'+e.insight+' insight</span><span>'+round(e.health)+'% host health</span></div>'+
   '<nav class="ecoNav">'+tabs.map((t,i)=>action(tab[i],t,0,page===tab[i])).join('')+'</nav>'
  let body=''
  const phase=routine(e),current=routines[phase]
  if(page==='host'){
   const awake=c.stage>=2&&c.trial===null
   body='<div class="ecoHero" style="background-image:linear-gradient(90deg,#190f28 10%,#26143388),url('+['cavern','forest','basin','barrier'][c.at%4]+'.png)"><small>DAY '+(1+Math.floor(e.age/720))+'　 /　 '+(awake?Math.ceil(90-e.age%90)+'s LEFT':'ROUTINE PAUSED')+'</small><h3>'+(awake?current[0]:c.trial!==null?'Dinner service':'First recovery')+'</h3>'+(awake?current[1]+' Next up, '+routines[(phase+1)%8][0]+'.':c.trial!==null?'Dinner overrides the normal routine.':'Restore the Cradle to start the host’s daily routine.')+'</div>'+
   '<p>Recovery across visited core districts drives host health. Above 80%, blooms grow more slowly. Below 45%, they accelerate.</p>'+
   grid(c.zones.map((q,i)=>!q.visited&&(i>=4||i>=c.stage)?'':card(regions[i],q.visited?round(q.recovery)+'% recovery · '+round(q.wild?.size||0)+'% wild growth'+meter(q.recovery)+meter(q.wild?.size||0,'#ff9891'):'Awaiting first visit',i===c.at?'<small>CURRENT DISTRICT</small>':action('visit','Travel',i))))+
   '<p>Two thriving colonies of one guild can seed a wild strain. It consumes water, damages lining and migrates at 70%. Feed a second local guild to restore diversity.</p>'+
   (z.wild?.size>=10?action('purge','Prune 45 growth · 5 biomass')+action('wild','Bank '+defs[z.wild.kind].name+' trait · 5 biomass'):'')+
   (e.news.length?'<p>'+e.news.join('<br>')+'</p>':'')
  }
  if(page==='survey'){
   if(z.voyage)body='<p>Regional samples are in the core districts. Here, enter the hollow to find relics and buried caches.</p>'+action('frontier','Open expedition',z.index,true)+action('atlas','Core atlas')
   else body='<p>'+e.found.length+' / 12 samples recovered. Track a site, walk within 2.7 m of the helix and press E with your scanner. Each find grants two insight, a gene sample and a permanent resource within 3.5 m.</p>'+
    grid(sites.filter(a=>a.region===c.at).map(a=>{
     const found=e.found.includes(a.id),near=dist(a,p)<=2.7
     return card(a.name,(found?a.story:genes[a.gene][0]+' · '+dist(a,p).toFixed(1)+' m away')+'<br>'+deposits[a.id%3][1],found?'<strong>'+deposits[a.id%3][0]+' active</strong>':action(near?'collect':'track',near?'Take sample':e.track===a.id?'Stop tracking':'Track site',a.id,true),images['flower'+a.id%3]||images[['digester','vacuole','gland'][a.id%3]])
    }))+'<p>Each district has three sites. Walk through a side gate or use the atlas to reach the next region.</p>'+action('atlas','Regional atlas')
  }
  if(page==='lab'){
   const n=colonies.find(q=>q.id===selected)||colonies[0]
   if(!n)body='<p>Grow a Generalist, Protein or Fibre guild here to start culturing.</p>'+action('build','Grow a guild')
   else{
    selected=n.id
    const cost=e.rank[2]?3:6
    body='<div class="ecoNav">'+colonies.map(a=>action('lab',name(a),a.id,a===n)).join('')+'</div>'+
     card('Generation '+(n.generation||0)+' · '+name(n),(n.traits?.map(i=>genes[i][0]).join(' + ')||'Original strain')+' · '+round(n.feed*100)+'% fed'+meter((n.culture||0)/1.2)+'Culture '+Math.floor(n.culture||0)+' / 120 · Keep feed at 75% to study local mutations.',action('inspect','Inspect organism',n.id),images[n.kind])+
     '<p>Grafting costs '+cost+' biomass. '+(e.rank[2]>=2?'Two trait slots. New grafts replace the oldest trait.':'One trait slot. Grafting replaces the current trait.')+' Banked genes are shared across all regions.</p>'+
     grid(genes.map(([title,desc],i)=>card(title,desc,n.traits?.includes(i)?'<strong>Expressed</strong>':e.genes.includes(i)?action('graft','Graft · '+cost,i,true,z.bio<cost):'<small>'+(i===8?'Mature hybrid + Iridescence':'Undiscovered')+'</small>')))
    donors=colonies.filter(a=>a!==n&&a.traits?.some(i=>!n.traits?.includes(i)))
    if(e.rank[2]>=2)body+='<p>Cross two distinct modified colonies at 75% feed and 55 vitality. The recipient inherits the donor’s first unique trait.</p>'+donors.map((a,i)=>action('cross','Cross with '+name(a)+' · '+cost,i)).join('')
   }
  }
  if(page==='science'){
   body='<p>Survey sites and beat mastery rounds for insight. Each branch has four tiers. Later tiers require the matching campaign chapter.</p>'+
   grid(paths.map(([name,...steps],i)=>{
    const rank=e.rank[i]
    return card(name+' · '+rank+'/4',steps.map(([label,desc],j)=>'<span class="ecoStep '+(rank>j?'learned':rank===j?'nextStep':'')+'"><b>'+(rank>j?'✓ ':j+1+'. ')+label+'</b><br>'+desc+'</span>').join(''),rank===4?'<strong>Complete</strong>':action('fund',rank>=c.stage?'Chapter '+(rank+1):'Research · '+(rank+1)+' insight',i,true,rank>=c.stage||rank>=e.insight))
   }))+action('evolve','Neural adaptations')
  }
  if(page==='cargo'){
   const n=stores.find(q=>q.id===origin)||stores[0]
   body='<p>Export surplus between matching storage tanks. Each district shares '+((e.rank[0]>=2?2:1)+(c.relics?.includes(5)?.5:0))+' unit/s of freight capacity. Priority ships first, then earlier routes. Local reserves stay protected.</p>'
   if(n){
    origin=n.id
    choices=c.zones.flatMap((b,i)=>i===c.at||!b.visited?[]:b.nodes.filter(m=>defs[m.kind].storage&&m.key===n.key).map(m=>({i,n:m})))
    body+='<div class="ecoNav">'+stores.map(a=>action('outbox',name(a)+' · '+a.key,a.id,a===n)).join('')+'</div>'+
     (choices.length?choices.map(({i,n:m},j)=>action('ship','Send to '+regions[i]+' #'+m.id+' · 5 biomass',j,true,z.bio<5||e.routes.some(r=>r.i===c.at&&r.id===origin&&r.j===i&&r.to===m.id))).join(''):'<p>Grow a '+n.key+' vacuole or vault in another visited region.</p>')
   }else body+='<p>Grow a vacuole to start a trade route.</p>'
   body+=grid(e.routes.map((r,i)=>card(r.key+' · '+r.rate.toFixed(2)+'/s',regions[r.i]+' #'+r.id+' → '+regions[r.j]+' #'+r.to+'<br>'+r.count.toFixed(1)+' delivered',action('priority',['Paused','Normal','Priority'][r.priority],i)+action('stoproute','Stop route',i))))+
    '<h3>Overhead membranes</h3><p>Raise a line to bypass the pulse slowdown. Research Peristaltic lift to increase its capacity.</p>'+
    z.links.map(l=>'<div class="ecoLine"><span>'+name(get(z,l.from))+' → '+name(get(z,l.to))+' · '+l.key+'</span>'+(l.raised?'<strong>Raised</strong>':action('lift','Lift · 3',l.id,false,z.bio<3))+'</div>').join('')
  }
  if(page==='mastery'){
   const objective=contract(e),r=e.run,goal=r?.goal??Math.min(85,67+2*e.level)
   body='<h3>Host mastery · Round '+(e.level+1)+'</h3><p>Survive four one-minute disruptions. Keep every district at '+goal+'% recovery or above, every bloom at or below 30% and all three guilds viable for 180 of 240 seconds, including the finish. Earn 4 insight and 30 biomass. A failed round leaves your factory intact.</p>'+
   card(objective.name,objective.desc+(objective.goal?' '+(r?r.work.toFixed(1)+' / ':'Target ')+objective.goal+objective.units+(r?meter(100*r.work/objective.goal):''):''))+
   (r?card(hazards[r.hazard][0]+' · '+Math.ceil(60-r.time%60)+'s',Math.floor(r.good)+' / 180 stable seconds'+meter(r.good/1.8)+Math.ceil(240-r.time)+'s remaining · '+guilds(c).filter(Boolean).length+'/3 guilds'):c.result==='win'?action('challenge','Start round '+(e.level+1),0,true):'<strong>Complete dinner to unlock.</strong>')+
   grid(Array.from({length:4},(_,j)=>{const i=(e.level+j)%4;return card((j+1)+'. '+hazards[i][0],hazards[i][1],r?.hazard===i?'<strong>Active</strong>':'')}))+
   e.records.map(a=>'<p>Round '+a.level+' · '+(a.win?'Passed':'Retry')+' · '+Math.floor(a.good)+'s stable · '+round(a.lowest)+'% low'+(a.work!=null&&contract({level:a.level-1}).goal?' · '+a.work.toFixed(1)+' / '+contract({level:a.level-1}).goal+' objective':'')+'</p>').join('')
  }
  dialog('Living biome','<div class="eco">'+intro+(feedback?'<aside>'+feedback+'</aside>':'')+body+action('close','Back to biome')+'</div>','ecology')
  return true
 }
}
