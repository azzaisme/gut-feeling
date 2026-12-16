import {unfinished,shortage,guildReport} from './guidance.ts'
import {legacy} from './legacy.ts'
import {incidents,hostLoad,buffered,crew} from './physiology.ts'
import {frontiers,accessible,startSite,localWeather,advanceSite,siteTask} from './frontier.ts'
import {nourish,ecosystem,conditions,cultivate,freight,lifecycle,hazards,contract} from './ecology.ts'
import {active,rush} from './reflex.ts'
import {fulfil} from './requests.ts'
import {monitor} from './director.ts'
import {dt,defs,dist,get,newGame,live,sockets,upgrades,connected} from './sim.ts'
import {secondsLeft,surge} from './rhythm.ts'
import {metabolism,waterRate,baseMix,clamp,viable} from './metabolism.ts'
export const regions=['The Cradle','Villus Forest','Fermentation Basin','Distal Barrier',...frontiers.map(f=>f.name)]
export const skies=['cavern','forest','basin','barrier',...frontiers.map(f=>['cavern','forest','basin','barrier'][f.skin])]
export const landscape=i=>'url(districts/'+i+'-atlas.webp)'
export const chapters=['First responders','A thirsty forest','Under pressure','The last line','Rainy day fund','Dinner service']
export const briefs=[
 'Link Collector → Digester for food. Send amino and lipid to separate tissue uptake sockets, and fibre to overflow. Deliver 25 sugar and reach 60 vitality.',
 'Visit the forest. Feed a second guild with water and nutrients. Keep two distinct guilds at 55 vitality and 40 population for 60 seconds.',
 'In the basin, ferment fibre with water. Route gas to a vent, waste to a drain and SCFA to tissue. Make 35 SCFA and keep pressure under 60 for 90 seconds.',
 'Use a charged beacon to target a patch. Deliver mucus and drain waste in BOTH colon districts. Hold lining ≥65 and bloom ≤25 in both for 90 seconds.',
 'Feed all three guilds and keep all districts at 65 recovery. Store 30 water and 30 mixed nutrients in connected vacuoles or vaults for 15 seconds.',
 'Maintain reserves and health, then start dinner. Finish with three viable guilds, all blooms ≤35, every region ≥55 and a final 30-second mean ≥75.'
]
export const events={
 ...incidents,
 first:['First meal',1,60],breakfast:['Breakfast',2,60],water:['Water break',2,45],pizza:['Pizza night',3,90],fibre:['Fibre-rich meal',3,75],sleep:['Quiet sleep',3,90],pulse:['Peristaltic pulse',3,30],bloom:['Residual bloom',4,60],dry:['Dry afternoon',4,90],stress:['Stress signal',5,60],dinner:['Mixed dinner',5,90],morning:['Morning',6,90]
}
const defaults=[[65,35,55,8,10],[48,35,45,15,10],[50,30,40,30,25],[45,30,30,48,20]]
function seed(z,strength,gate=0){
 if(z.patches.length>=8)return false
 let id=z.sequence++,a=id*2.4
 z.patches.push({id,strength,x:gate?gate*8:Math.sin(a)*4.5,z:gate?0:Math.cos(a)*4.5,kind:['Blob','Filament','Island'][id%3],coat:0})
 return true
}
function district(z){
 let [hydration,nutrients,lining,bloom,pressure]=defaults[z.index%4]
 Object.assign(z,{hydration,nutrients,lining,bloom,pressure,drained:0,mucus:0,vitality:35,recovery:35,samples:[],patches:[],sequence:1,high:0,critical:0,emergency:0,spread:0,visited:!z.index,trend:0,previous:35,metrics:{},suppressed:0})
 let count=[1,1,3,4][z.index%4]
 for(let i=0;i<count;i++)seed(z,2*bloom/count)
 return z
}
export function campaign(old=newGame()){
 return {version:7,zones:[district(old)],at:0,stage:1,hold:0,miss:0,points:0,clock:0,phase:'first',trial:null,average:[],history:[],seen:{},result:'',attempts:0,seed:72051,prior:[],achieved:[],mods:[],reports:[],plans:[],orders:0,interventions:0,buffered:0,authored:[],event:{id:'first',mode:'active',left:60},taught:[],scfa:0}
}
export function openWorld(c){
 if(c.zones.length===12)return
 for(let i=c.zones.length;i<12;i++){
  const z=district(newGame(i,c.stage))
  if(i>=4)startSite(z)
  z.mods=c.mods;c.zones.push(z)
 }
 ecosystem(c)
}
export function travel(c,i){
 if(!accessible(c,i))return c.zones[c.at]
 if(i>=4)openWorld(c)
 let a=c.zones[c.at],b=c.zones[i]
 if(!b)return a
 b.bio=a.bio;b.visited=true;c.at=i;return b
}
export function buy(c,i){
 const u=upgrades[i]
 if(!u||c.points<u[1]||c.stage<u[2]||c.mods.includes(i))return false
 c.mods.push(i);c.points-=u[1];for(let z of c.zones)z.mods=c.mods;return true
}
export function respec(c){
 if(c.stage!==6||c.respec||c.trial!==null||c.zones.some(z=>z.nodes.some(n=>defs[n.kind].storage&&n.inv[n.key]>defs[n.kind].storage)||z.links.some(l=>l.length>18)))return false
 c.points+=c.mods.reduce((x,i)=>x+upgrades[i][1],0);c.mods=[];c.respec=true
 for(let z of c.zones)z.mods=c.mods
 return true
}
export const guilds=c=>['colony','protein','fibre'].map(k=>c.zones.slice(0,4).some(z=>z.nodes.some(n=>n.kind===k&&viable(n)&&live(z,n))))
export const stock=c=>['water','mixed'].map(k=>c.zones.slice(0,4).reduce((a,z)=>a+z.nodes.filter(n=>defs[n.kind].storage&&n.key===k&&live(z,n)&&z.links.some(l=>l.to===n.id)).reduce((v,n)=>v+n.inv[k],0),0))
export const mean=c=>c.average.reduce((a,b)=>a+b,0)/Math.max(1,c.average.length)
export const ready=c=>c.stage>=4&&c.zones.slice(0,4).every(z=>z.recovery>=65)&&guilds(c).every(Boolean)&&stock(c).every(x=>x>=30-1e-6)
export function begin(c){
 if(c.stage!==6||c.trial!==null||c.result||!ready(c))return false
 c.trial=-30;c.attempts++;c.average=[];c.interventions=0;return true
}
export function attack(c,i,id,beaconId=0){
 let z=c.zones[i],p=z?.patches.find(a=>a.id===id)
 if(c.stage<4||!p||z.order||c.zones.filter(q=>q.order).length>=2||!z.visited)return false
 let beacon=z.nodes.find(n=>(!beaconId||beaconId===n.id)&&n.kind==='beacon'&&live(z,n)&&n.cool<=z.time&&n.charge>=99.999)
 if(!beacon&&(z.critical<20||z.emergency>z.time||z.nodes.some(n=>n.kind==='beacon'&&live(z,n)&&(n.rate>0||n.charge>=99.999))))return false
 if(beacon){beacon.charge=0;beacon.cool=z.time+(c.mods.includes(7)?36:45);c.orders++}
 else z.emergency=z.time+180
 z.order={id,eta:4,left:15,rate:beacon?2:1};return true
}
function environment(c,z,w){
 const mend=active(z,dt)&&!rush(z,dt)
 if(mend)z.lining=clamp(z.lining+.7*dt)
 for(let p of z.patches){
  let guards=z.nodes.filter(n=>n.kind==='defence'&&n.feed>.75&&!n.dormant&&dist(n,p)<=10).length
  let waste=z.nodes.some(n=>n.inv.waste>10.8&&dist(n,p)<5)
  if(mend)p.coat=Math.max(p.coat,dt)
  if(z.metrics.m>.02)p.coat=30
  let growth=.12*(1-z.lining/110)*w.growth*(1-p.strength/110)+(waste?.04:0)-(z.lining>65?.06:0)-Math.min(.76,(z.research?.[3]>=2?.378:.28)*guards)-(p.coat>0?.12:0)
  if(z.voyage?.relay){
   // Neighbouring relays share an immune response across the two trails.
   const peer=c.zones[z.index^1]
   growth-=peer?.voyage?.relay ? .24 : .09
  }
  if(z.index===10&&z.lining<70)growth+=.038
  if(z.relics?.includes(6)&&guards)growth-=.056*guards
  if(z.index<2&&z.nodes.some(n=>n.feed>.55))growth-=.10
  if(z.order?.id===p.id&&z.order.eta<=0)growth-=z.order.rate
  p.coat=Math.max(0,p.coat-dt);p.strength=clamp(p.strength+growth*dt)
 }
 z.suppressed+=z.patches.filter(p=>!p.strength).length;z.patches=z.patches.filter(p=>p.strength>0)
 if(z.order){
  if(z.order.eta>0)z.order.eta-=dt;else z.order.left-=dt
  if(!z.order.left||!z.patches.some(p=>p.id===z.order.id))z.order=null
 }
 z.bloom=clamp(z.patches.reduce((v,p)=>v+p.strength/2,0))
 z.high=z.bloom>50?z.high+dt:0;z.critical=z.bloom>75?z.critical+dt:0
 let vs=z.nodes.filter(viable)
 z.vitality=vs.reduce((a,n)=>a+n.vitality,0)/Math.max(vs.length,1)
 z.recovery=Math.min(vs.length?100:55,.20*z.hydration+.20*z.nutrients+.25*z.lining+.20*(100-z.bloom)+.10*(100-z.pressure)+.05*z.vitality)
 if(z.recovery>=65&&!z.up){z.up=true;z.speedTime=z.time}else if(z.recovery<55)z.up=false
 if(c.clock%40===0){z.trend=z.recovery-z.previous;z.previous=z.recovery}
}
function spread(c,z){
 if(z.high<30||z.spread>z.time)return
 let p=z.patches.find(p=>p.strength>8)
 if(!p)return
 let b=c.zones.find(q=>!!q.voyage===!!z.voyage&&q.visited&&Math.abs(q.index-z.index)===1&&q.lining<50&&z.lining<50&&q.patches.length<8)
 if(seed(b||z,8,b?Math.sign(z.index-b.index):0)){p.strength-=8;z.spread=z.time+60}
}
function forecast(c){
 c.seed=(Math.imul(1664525,c.seed)+1013904223)>>>0
 let pool=Object.keys(events).filter(k=>!['first','morning'].includes(k)&&events[k][1]<=c.stage)
 if(!pool.length)return {id:'first',mode:'quiet',left:1}
 let allowed=pool.filter(k=>!c.prior.includes(k))
 if(!allowed.length)allowed=pool.filter(k=>k!==c.prior.at(-1))
 let weighted=allowed.flatMap(k=>events[k][1]===c.stage?[k,k]:[k])
 let id=c.authored.shift()||weighted[c.seed%weighted.length]
 c.prior=[...c.prior.slice(-1),id]
 return {id,mode:'forecast',left:c.mods.includes(9)?50:30}
}
function schedule(c){
 let e=c.event
 if(e.left>0)return
 if(e.mode==='forecast'){
  e.mode='active';e.left=events[e.id][2]
  if(e.id==='infection')for(const z of c.zones.slice(0,4))if(z.visited)seed(z,10)
  if(e.id==='bloom')seed(c.zones[3],14)
 }else if(e.mode==='active'){
  const failed=c.zones.slice(0,4).filter(z=>buffered(z,e.id)!==null?z.visited&&!buffered(z,e.id):e.id==='dry'||e.id==='water'?z.hydration<50:e.id==='bloom'?z.bloom>35:e.id==='fibre'?z.pressure>=60:!z.nodes.some(viable))
  e.failed=failed.map(z=>regions[z.index]);e.mode='recovery';e.left=25
 }else{
  if(e.mode==='recovery'){
   const success=!e.failed.length
   if(success){
    c.buffered++
    if(c.achieved.includes(e.id))c.zones[c.at].bio+=8
    else{c.achieved.push(e.id);c.points++}
   }
   c.reports.unshift(events[e.id][0]+(success?' · Buffered':' · Check '+e.failed.join(', ')))
   c.reports.length=Math.min(12,c.reports.length)
  }
  c.event=forecast(c)
 }
}
export function weather(c){
 let e=c.event,t=c.trial,id=t!==null?t<0?'forecast':t<90?'dinner':t<180?'sleep':t<270?'dry':'morning':e.mode==='active'?e.id:'normal'
 let j=Math.min(c.stage,4)-1,food=[.3,.6,.9,1.2][j],water=[.25,.4,.55,.75][j],mix=baseMix
 if(id==='first'){food=1.5;water=55/60}
 if(id==='breakfast'){food+=1.5;water+=.6}
 if(id==='water')water+=1
 if(id==='pizza'){food+=2.5;mix=[.45,.2,.25,.1]}
 if(id==='fibre'){food+=1.8;mix=[.25,.15,.05,.55]}
 if(id==='sleep'){food*=.35;water*=.65}
 if(id==='dry')water*=.35
 if(id==='dinner'){food+=2.5;water+=.35;mix=[.35,.20,.15,.30]}
 if(id==='morning'&&t<300)water+=.5
 let stress=id==='stress'||id==='dry'&&t!==null
 const load=hostLoad(id,e.left)
 return conditions(c,{...load,id,food:food*load.food,water:water*load.water,mix:load.mix||mix,demand:stress?1.1:load.demand,growth:stress?1.25:id==='sleep'?.75:load.growth,dry:id==='dry'?-.15:0,pressure:id==='stress'?.1:0,next:t!==null?(t<0?'dinner':t>=60&&t<90?'sleep':t>=150&&t<180?'dry':''):e.mode==='forecast'?e.id:''})
}
// Compare local tides under the same host conditions. No travel or ticks.
export function inletForecast(c,index){
 if(![4,8,11].includes(index))return null
 const z=c.zones[index]??{index,time:0,voyage:{},relics:c.relics}
 const w=weather(c),resource=index===4?'food':'water'
 const rate=time=>{
  const local=localWeather({...z,time},w,c)
  return resource==='food'?local.food:waterRate(z,local)
 }
 return {resource,now:rate(z.time),next:rate(surge(z)?20:0),left:secondsLeft(z),visited:!!z.visited}
}
function unlock(c){
 c.stage++;c.points+=3;c.hold=c.miss=0;c.zones[c.at].bio+=30
 if(c.stage<=4&&c.zones.length<4)c.zones.push(district(newGame(c.stage-1,c.stage)))
 for(let z of c.zones){z.stage=c.stage;z.mods=c.mods;sockets(z)}
 c.authored.push(...({2:['breakfast','water'],3:['fibre'],4:['bloom'],5:['dinner','dry']}[c.stage]||[]))
}
export function audit(c){
 const reasons=[]
 if(mean(c)<75)reasons.push('Final mean below 75.')
 guilds(c).forEach((x,i)=>{if(!x)reasons.push(['Generalist','Protein','Fibre'][i]+' guild needs feed.')})
 for(let z of c.zones.slice(0,4)){
  if(z.recovery<55)reasons.push(regions[z.index]+' below 55 recovery.')
  if(z.bloom>35)reasons.push(regions[z.index]+' bloom above 35.')
 }
 return reasons
}
export function step(c,emit=()=>{},signal=()=>{}){
 if(c.result==='loss')return
 c.clock++
 if(c.trial===null)schedule(c)
 const e=ecosystem(c),a=c.zones[c.at],w=weather(c)
 if(e.routes.length)freight(c)
 if(w.id!==c.phase&&c.trial!==null)signal(w.id)
 else if(w.id!==c.phase&&['pizza','stress','pulse','breakfast','water','fibre','bloom','sleep','dry','dinner'].includes(w.id))emit('host',w.id==='fibre'?'mealFibre':w.id)
 if(w.id!==c.phase&&Object.hasOwn(incidents,w.id))emit('incident',w.id)
 c.phase=w.id
 for(let z of c.zones){
  if(!z.visited)continue
  z.time+=dt;z.mods=c.mods;z.research=e.rank
  for(let n of z.nodes)if(defs[n.kind].storage)n.capacity=defs[n.kind].storage*(c.mods.includes(3)?1.25:1)
  crew(z,a)
  let before=z.bio,acid=z.acids
  nourish(e,z)
  const climate=localWeather(z,w,c)
  if(c.finale===0)z.toxins=Math.max(0,(z.toxins||0)-.21*dt)
  if(c.finale===1)z.pressure=Math.max(0,z.pressure-.3*dt)
  const danger=Math.max(z.heat||0,z.acidLoad||0,z.toxins||0)
  metabolism(z,climate,z===a?emit:()=>{})
  if(z===a&&danger>60&&Math.max(z.heat,z.acidLoad,z.toxins)<=60)emit('host','comeback')
  if(z.voyage)advanceSite(z)
  cultivate(c,z,climate,signal)
  if(z!==a)a.bio+=z.bio-before
  if(!z.voyage&&c.stage>=3)c.scfa+=z.acids-acid
  environment(c,z,climate);monitor(z)
 }
 fulfil(c,signal)
 for(let z of c.zones)if(z.visited)spread(c,z)
 if(c.stage===4&&!c.orders)for(let z of c.zones.slice(2,4)){
  if(!z.patches.length&&z.nodes.some(n=>n.kind==='beacon'&&n.charge>=99.999&&live(z,n)))seed(z,12)
 }
 if(a.bio<12)a.bio=Math.min(12,a.bio+.15*dt)
 const gs=guilds(c)
 lifecycle(c,signal,gs.every(Boolean))
 gs.forEach((yes,i)=>{if(yes&&!c.taught.includes(i)){c.taught.push(i);c.points++}})
 if(c.trial!==null){
  c.average.push(c.zones.slice(0,4).reduce((v,z)=>v+z.recovery,0)/4)
  if(c.average.length>120)c.average.shift()
  c.trial+=dt
  if(c.trial>=360){c.failed=audit(c);c.result=c.failed.length?'loss':'win';c.trial=null;c.phase='normal';signal(c.result)}
  return
 }
 c.event.left-=dt
 let z=c.zones[0],ok=false,hold=0
 switch(c.stage){
 case 1:ok=z.sugar>=25&&z.nodes.some(n=>n.kind==='colony'&&n.vitality>=60)&&z.nodes.some(n=>n.kind==='digester'&&n.made>0);break
 case 2:ok=c.zones[1].visited&&gs.filter(Boolean).length>=2;hold=60;break
 case 3:ok=c.zones[2].visited&&c.zones.slice(0,4).some(q=>q.relief>0&&q.nodes.some(n=>n.kind==='fermenter'&&n.made>0))&&c.zones.slice(0,4).every(q=>q.pressure<60);hold=90;break
 case 4:ok=c.orders&&c.zones.slice(2,4).every(q=>q.visited&&q.mucus>0&&q.drained>0&&q.lining>=65&&q.bloom<=25);hold=90;break
 case 5:ok=ready(c);hold=15;break
 }
 if(ok){c.hold+=dt;c.miss=0}else if((c.miss+=dt)>1){
  if(c.stage===2&&c.hold>=1){
   c.guildReset={seconds:Math.floor(c.hold),reason:shortage(c)}
   signal('guildReset')
  }
  c.hold=0
 }
 if(ok&&c.hold>=hold&&(c.stage!==3||c.scfa>=35)){unlock(c);signal('stage'+c.stage)}
}
export function task(c){
 const z=c.zones[c.at],st=c.stage
 const run=c.eco?.run
 if(run){
  const o=contract(c.eco)
  return ['Mastery '+(c.eco.level+1)+' · '+o.name,Math.floor(run.good)+'/180 stable seconds · '+(o.goal?o.desc+' '+Math.floor(run.work)+'/'+o.goal+o.units:'Keep all districts ≥'+run.goal+'%, bloom ≤30 and all guilds fed.')+' C for details.','free']
 }
 if(z.voyage&&c.result==='win')return siteTask(z)
 if(c.result==='win'&&c.finale===undefined){
  const {links,count,chapter}=legacy(c)
  return [chapter===7?'The long nerve':'The last meal',links+'/8 relays · '+count+'/40 restorations. Open the night shift.','legacy']
 }
 if(c.result)return [c.result==='win'?'Beyond dinner':'Dinner review',c.result==='win'?'Press C for host mastery or continue building.':'Open the atlas for your results.','free']
 if(c.trial!==null)return [c.phase+' · '+Math.ceil(c.trial<0?-c.trial:360-c.trial)+' s',Math.round(mean(c))+'% rolling mean · '+guilds(c).filter(Boolean).length+'/3 guilds · '+(audit(c)[0]||'On track'),'map']
 if(z.voyage)return siteTask(z)
 if(st===1){
  if(!connected(z,z.nodes[1],'food'))return ['Feed the digester','Press F and select Collector then Digester. Or press B for Field plans.','link','food']
  for(let k of ['amino','lipid','fibre'])if(!connected(z,z.nodes[1],k))return ['Route '+k,'Link Digester to '+(k==='fibre'?'Fibre overflow':'a free Tissue uptake')+'. Use Tab to see the lines.','link',k]
  return ['Grow the starter colony',z.sugar.toFixed(1)+'/25 sugar · '+Math.floor(z.nodes[2].vitality)+'/60 vitality. Gather buds for the next district.','wait']
 }
 if(st<=4&&!c.zones[st-1].visited)return ['Visit '+regions[st-1],'Use the atlas. Open Field plans for a costed starter layout.','map']
 const wire=unfinished(z)
 if(wire)return ['Finish the '+wire.key+' line',defs[wire.a.kind].name+' → '+defs[wire.b.kind].name+' · '+wire.price+' biomass','wire',wire.key]
 if(st===2){
  if(!c.zones[1].nodes.some(n=>n.kind==='protein'))return ['Grow the protein guild',c.at===1?'Plant the Forest nursery. Finish its water line.':'Return to Villus Forest.','nursery']
  const rows=guildReport(c),ready=rows.filter(r=>r.ok).length,bad=rows.find(r=>!r.ok)
  return [ready+'/2 guilds · '+Math.min(60,Math.floor(c.hold))+'/60s',ready>=2?'Keep both fed for 60 seconds.':bad?bad.title+' · '+bad.reason+' · '+(bad.flow||'Vitality '+Math.floor(bad.n.vitality)+'/55 · Pop '+Math.floor(bad.n.pop)+'/40'):'Grow a second guild.','guilds']
 }
 let counts=['','',guilds(c).filter(Boolean).length+'/2 guilds',Math.min(35,Math.floor(c.scfa))+'/35 SCFA',c.orders?'Barrier repair':'Target a patch',stock(c).map(Math.floor).join(' / ')+' stored','Dinner service']
 return [counts[st]+(st<6?' · '+Math.min(Math.floor(c.hold),[0,0,60,90,90,15][st])+'/'+[0,0,60,90,90,15][st]+'s':''),briefs[st-1],'map']
}
