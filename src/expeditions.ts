import {supplyHint,passageKey,frontiers,accessible,complete,total,deliver,progress,project,nursery,rounds,passages,graftCount,graftTarget} from './frontier'
import {defs,live} from './sim'
import lines from './lines.json'
import {landscape,inletForecast} from './campaign'

function tideChart(c,index){
 const tide=inletForecast(c,index)
 if(!tide)return ''
 const {resource,now,next,left,visited}=tide,peak=Math.max(now,next,.001)
 const row=(label,value)=>'<div><span>'+label+'</span><i aria-hidden="true" style="width:'+100*value/peak+'%"></i><b>'+value.toFixed(2)+'/s</b></div>'
 return '<section class="tideChart"><b>Incoming '+resource+'</b> · At Gary’s current intake'+
  row(visited?'Now':'On arrival',now)+row('After '+left+'s',next)+'</section>'
}

export function expedition(key,id,context){
 const {book:c,player,btn,dialog,arrive,enter,replaceZone,save,flourish,say,bindings}=context
 if(!['frontier','outpost','deposit','restoreSite','descend','seedSite'].includes(key))return false
 let feedback=''
 if(key==='outpost'&&id>=4&&accessible(c,id)){arrive(id);key='frontier'}
 const label=code=>passageKey(bindings,code)
 const a=c.zones[c.at]
 const i=key==='frontier'&&frontiers[id-4]?id-4:Math.max(0,c.at-4)
 const f=frontiers[i],j=f.index,z=c.zones[j],v=z?.voyage,l=progress(c,i),here=c.at===j
 const open=accessible(c,j),busy=c.trial!==null||!!c.eco?.run
 if(here&&!busy){
  if(key==='seedSite'){
   const kit=nursery(a,player)
   if(kit&&kit.cost<=a.bio){replaceZone(kit.s);return true}
  }
  if(key==='descend'){enter();return true}
  if(key==='deposit'){
   const x=deliver(a,id)
   feedback=x>0?'Delivered '+x.toFixed(1)+' '+project(i,l).keys[id]+'.':'No surplus yet. Fill a local tank above its reserve.'
   if(x>0)flourish(440)
   save()
  }
  if(key==='restoreSite'&&complete(c)){
   context.chirp()
   if(total(c)===20)say('halfway')
   if(total(c)===40)say('allSites')
   save()
   return expedition('frontier',j,context)
  }
 }
 const p=project(i,l),kit=here&&!busy&&!l?nursery(a,player):null
 const count=total(c),secrets=frontiers.reduce((s,x)=>s+(c.zones[x.index]?.voyage.secrets.length||0),0)
 const cards=frontiers.map(x=>{
  const u=progress(c,x.i),can=accessible(c,x.index)
  const status=can?(c.at===x.index?'HERE':c.zones[x.index]?.visited?'VISITED':'OPEN'):'CH. '+x.chapter
  return '<button class="zoneCard" aria-pressed="'+(i===x.i)+'" style="--tone:'+x.hex+';--art:'+landscape(x.index)+'" data-cmd="frontier" data-id="'+x.index+'"><small>'+status+'　'+u+'/5</small><b>'+x.name+'</b><span>'+('<i class="grown"></i>'.repeat(u)+'<i></i>'.repeat(5-u))+'</span></button>'
 }).join('')
 let content=''
 if(!open)content='<p>Reach chapter '+f.chapter+(i>=2?' and finish the first project in '+frontiers[i-2].name:'')+'.</p>'
 else if(busy)content='<p>Finish the current trial before starting an expedition.</p>'
 else if(!here)content=btn('outpost','Travel to '+f.name+'  ↗',j,true)
 else if(!p)content='<p>Sanctuary restored. '+f.story+' You found '+v.secrets.length+' of 5 caches.</p>'
 else if(c.stage<p.stage)content='<p>Unlock chapter '+p.stage+' in the core districts to begin '+p.name+'.</p>'
 else{
  const ready=v.claimed&&v.work>=p.work&&p.goals.every((g,k)=>v.paid[k]+1e-6>=g)
  const workers=z.nodes.filter(n=>n.kind===p.kind)
  const tip=v.work>=p.work?' ✓':!workers.length?'<br>Grow a '+defs[p.kind].name:
   workers.some(n=>live(z,n)&&n.rate>.001)?'':'<br>Check inputs and outputs'
  const boxes=p.keys.map((k,b)=>{
   const available=z.nodes.filter(n=>defs[n.kind].storage&&n.key===k&&live(z,n)).reduce((s,n)=>s+Math.max(0,n.inv[k]-n.reserve),0)
   const owed=p.goals[b]-v.paid[b],done=owed<=1e-6
   const amount=Math.min(available,owed)
   const action=done?'✓ Delivered':available<=0?supplyHint(z,k):btn('deposit','Deliver '+(amount<.05?'trace':amount.toFixed(1)),b)
   return '<div><b>'+k+'　'+Math.floor(v.paid[b]+1e-6)+' / '+p.goals[b]+'</b><br>'+action+'</div>'
  }).join('')
  content='<header>'+rounds[l][0]+'　/　'+p.name+'　·　'+(l+1)+' of 5</header>'+
   '<div class="supplies">'+boxes+'<div><b>'+defs[p.kind].name+'</b><br>'+Math.floor(v.work)+' / '+p.work+' working seconds'+tip+'</div></div>'+
   '<p>'+(feedback||'Deliver from local vacuoles or vaults. Reserves stay put. Your factory runs while you explore.')+'</p>'+
   (kit?(kit.cost<=a.bio?btn('seedSite','Grow starter network · '+kit.cost+' biomass'): '<p>Gather '+Math.ceil(kit.cost-a.bio)+' more biomass for an optional starter network.</p>'):'')+
   (!v.claimed?'<p>'+passages[i]+'. '+(v.route?.cache?'Cache secured.':'✦ Take 16 biomass and 1 insight, or plant the cache for +10% food and water in '+frontiers[graftTarget(i)].name+'.')+'</p>':'')+
   (v.claimed?'<b>◆ Relic secured　</b>':btn('descend',v.route?'Resume hollow · '+v.route.lit.length+' signals':'Enter hollow  ↓',0,true))+
   (ready?btn('restoreSite','Restore · +1 AP · +2 insight · +'+(30+l*6)+' biomass',0,true):btn('close','Back to factory'))
 }
 dialog('Beyond the villi','<header>'+count+' / 40 restorations　  ✦ '+secrets+' caches　  '+(c.relics?.length||0)+' / 8 relic powers</header>'+
  (c.result==='win'?btn('legacy','Night shift · Relays & endings'):'')+
  (count===40?'<p>The first heartbeat echoes through all twelve districts. Every sanctuary is alive again.</p>':'')+
  '<div class="zoneGrid">'+cards+'</div><section class="mission" style="--tone:'+f.hex+'"><b>'+f.name+'</b> · '+f.rule+(open?tideChart(c,j):'')+
  (graftCount(c,i)?'<p>Grafts supply +'+10*graftCount(c,i)+'% food and water here.</p>':'')+
  '<p>'+(l?'◆ Active across the biome　':'First restoration unlocks　')+f.reward+'</p>'+(here&&v.charted.length?'<p class="memory">“'+lines['find'+j+'-'+(v.charted.length-1)]+'”</p>':'')+content+'</section>'+
  btn('atlas','Core districts · '+label('KeyM'))+btn('build','Build')+btn('flow','Production')+'<small>　'+label('KeyY')+' to close · Simulation paused</small>','expedition')
 return true
}
