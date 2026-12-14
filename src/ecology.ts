// Ecology runs on simulation time, including when the player is in another district.
import {get,defs,live,cap,dt,dist} from './sim.ts'
const clamp=(x,max=100)=>Math.min(max,Math.max(0,x))
export const sites=[
 ['Amber nursery',-8,6,'A dormant strain survived in a sugar crystal.',0],
 ['Salt spring',6,7.7,'The spring stores water between meals.',1],
 ['Old inoculum',1.7,-9.4,'A lineage that sleeps through shortages.',2],
 ['Spore balcony',-7.4,-6.7,'These spores share nutrients across the forest.',3],
 ['Glass cistern',7.4,5.6,'A second sample of the water-saving strain.',1],
 ['Blue scar',-4.5,8.2,'A protective coat resists pressure damage.',4],
 ['Sour chimney',8.8,-4.2,'This colony lives in acidic seepage.',5],
 ['Compost reef',-6.1,7.6,'A scavenger digests the waste of other guilds.',6],
 ['Sunken nursery',-1.7,-9.7,'Dormant cells survived the last bloom.',2],
 ['Ivory breach',-7.6,6.1,'The old barrier still carries a mucus-producing strain.',7],
 ['Violet vent',4.7,-8.6,'This lineage was carried here from the basin.',5],
 ['Lost colony',8.3,5.4,'A surviving wild colony carries the recycler trait.',6]
].map(([name,x,z,story,gene],id)=>({id,name,x,z,story,gene,region:Math.floor(id/3)}))
export const deposits=[
 ['Nutrient pool','Adds 0.08 sugar/s to the closest sugar consumer.'],
 ['Spring','Adds 0.12 water/s to the closest water consumer.'],
 ['Repair bed','Repairs 0.25 integrity/s on the most damaged organism.']
]
// A survey opens a permanent local resource. Overlapping sites each have a finite rate.
export function nourish(e,z){
 for(const id of e.found){
  const a=sites[id]
  if(a.region!==z.index)continue
  const kind=id%3,key=kind===0?'sugar':'water'
  let best=null,value=Infinity
  for(const n of z.nodes){
   const d=dist(a,n)
   if(d>3.5||n.ready>z.time||n.paused)continue
   if(kind!==2&&(!defs[n.kind].inputs.includes(key)||n.inv[key]>=cap(key,n)))continue
   const priority=kind===2?n.integrity:d
   if(priority<value){best=n;value=priority}
  }
  if(!best)continue
  if(kind===2)best.integrity=clamp(best.integrity+.25*dt)
  else best.inv[key]=Math.min(cap(key,best),best.inv[key]+dt*(kind===0?.08:.12))
 }
}
export function gateEntry(z,side,lane){
 // Arrive facing into the connected room. Leave clearance for old builds by the gate.
 for(let radius of [9.85,9,8,7,6,5,4,3,2,1,0])for(let offset of [0,.9,-.9,1.8,-1.8,2.7,-2.7,4,-4,5,-5]){
  const p={x:-side*radius,z:lane+offset}
  if(Math.hypot(p.x,p.z)<=10.6&&z.nodes.every(n=>dist(n,p)>defs[n.kind].r+.32))return p
 }
 return null
}
export const genes=[
 ['Ravenous','+45% biomass, +40% water use.'],
 ['Osmotic','Half water use, −12% biomass.'],
 ['Sleeper','75% less starvation damage.'],
 ['Symbiotic','+30% biomass near a different fed guild within 5 m.'],
 ['Armoured','80% less pressure and bloom damage.'],
 ['Acid tolerant','+20% feeding capacity under stress or high pressure.'],
 ['Scavenger','Generalist or Fibre only. Assimilates nearby waste. Connect a waste line and an enzyme outlet to refine 0.16 waste into 0.08 enzyme/s.'],
 ['Silk','Consumes an extra 20% water to secrete 0.06 mucus per meal.'],
 ['Prismatic','Rare hybrid. +35% biomass and suppresses wild growth.']
]
export const paths=[
 ['Industry',['Peristaltic lift','Raised pipes carry 50% more.'],['Express freight','Double regional cargo speed.'],['Catalysis','Digesters process 12% faster.'],['Recovery loop','Reclaim 15% of spilled food as biomass.']],
 ['Diversity',['Seed bank','Survey rewards double.'],['Canopy','Two local guilds repair 0.04 lining/s.'],['Coexistence','Wild growth competes half as much.'],['Sanctuary','Three local guilds suppress blooms.']],
 ['Genetics',['Cloning','Grafts cost 3 instead of 6.'],['Hybridisation','Keep two traits in one colony.'],['Selective culture','Mutations mature twice as fast.'],['Iridescence','Mature hybrids can produce a rare strain.']],
 ['Immunity',['Triage','Beacons charge 25% faster.'],['Watch cells','Defenders suppress patches 35% faster.'],['Tolerance','Reduce host stress demand by 50%.'],['Memory','Wild colonies cannot migrate across gates.']]
]
export const routines=[
 ['Breakfast','More food, especially sugar.',1.18,1,.0],
 ['Morning run','Higher demand and less water.',1,.84,.07],
 ['Desk shift','Stress increases bloom growth.',1,1,.04],
 ['Fibre lunch','Fibre-rich food arrives.',1.24,1,0],
 ['Prescription','Antibiotics slow colonies and wild growth.',1,1,.02],
 ['Tea break','Water supply increases.',1,1.32,0],
 ['Evening meal','Amino acids and lipids rise.',1.25,1,.03],
 ['Sleep','Water and food slow down.',.72,.82,0]
]
export function ecosystem(c){
 return c.eco??={age:0,health:65,insight:0,rank:[0,0,0,0],found:[],genes:[],routes:[],track:-1,level:0,best:0,records:[],run:null,news:[]}
}
export function bulletin(e,text){
 e.news.unshift(text);e.news.length=Math.min(6,e.news.length)
}
export function discover(c,p,id){
 const a=sites[id],e=ecosystem(c)
 if(!a||a.region!==c.at||e.found.includes(id)||!Number.isFinite(dist(a,p))||dist(a,p)>2.7)return false
 e.found.push(id);e.insight+=2;e.track=-1
 if(!e.genes.includes(a.gene))e.genes.push(a.gene)
 c.zones[c.at].bio+=e.rank[1]?16:8
 bulletin(e,a.name+' · '+genes[a.gene][0]+' isolated')
 return true
}
export function research(c,i){
 const e=ecosystem(c),r=e.rank[i]
 if(!paths[i]||r>=4||e.insight<r+1||c.stage<r+1)return false
 e.insight-=r+1;e.rank[i]++;return true
}
export function graft(c,n,gene){
 const z=c.zones[c.at],e=ecosystem(c),cost=e.rank[2]?3:6
 if(!z.nodes.includes(n)||gene===6&&n.kind==='protein'||!defs[n.kind].yield||!e.genes.includes(gene)||z.bio<cost||n.traits?.includes(gene))return false
 const traits=[gene,...(n.traits||[])].slice(0,e.rank[2]>=2?2:1)
 if(n.traits?.includes(6)&&!traits.includes(6)&&z.links.some(l=>l.to===n.id&&l.key==='waste'||l.from===n.id&&l.key==='enzyme'))return false
 if(n.traits?.includes(6)&&!traits.includes(6)){
  z.discarded+=n.inv.enzyme;n.inv.enzyme=0
  if(n.kind!=='protein'){z.discarded+=n.inv.waste;n.inv.waste=0}
 }
 z.undo=null
 n.traits=traits
 n.culture=0;n.generation=(n.generation||0)+1;z.bio-=cost
 return true
}
export function breed(c,a,b){
 const z=c.zones[c.at],e=ecosystem(c)
 if(e.rank[2]<2||a===b||![a,b].every(n=>z.nodes.includes(n)&&live(z,n)&&!n.dormant&&n.traits?.length&&n.feed>=.75&&n.vitality>=55))return false
 const trait=b.traits.find(g=>!a.traits.includes(g))
 return trait!==undefined&&graft(c,a,trait)
}
export const routine=e=>Math.floor(e.age/90)%8
export const hazards=[
 ['Heatwave','Water supply falls and demand climbs.'],
 ['Antibiotic course','Colonies lose feeding capacity. Armoured cells resist.'],
 ['Banquet','Extra food and pressure strain the ducts.'],
 ['Relapse','Bloom patches flare in all districts.']
]
export function conditions(c,w){
 const e=ecosystem(c)
 if(c.stage<2||c.trial!==null)return w
 const index=routine(e),[, ,food,water,strain]=routines[index]
 const h=e.run?.hazard,scale=e.run?1+.06*Math.min(e.level,8):1
 const sick=e.health<45
 return {...w,food:w.food*food*(h===2?1.55:1),water:w.water*water*(h===0?.69:1),
  mix:w.id!=='normal'?w.mix:index===3?[.32,.15,.13,.4]:index===6?[.3,.32,.22,.16]:w.mix,
  demand:1+(w.demand-1+strain+(h===0?.12:0))*(e.rank[3]>=3?.5:1),
  growth:w.growth*(sick?1.24:e.health>80?.91:1)*(index===2?1.22:1)*(h===3?1.65:1),
  pressure:w.pressure+(h===2?.68*scale:0),antibiotics:w.id==='course'?.78:h===1?.84:index===4?.96:1}
}
export function upgradeLine(z,l){
 if(!z.links.includes(l)||l.raised||z.bio<3)return false
 z.bio-=3;l.raised=true;l.paid+=3;return true
}
export function route(c,i,id,j,to){
 const e=ecosystem(c),z=c.zones[c.at],a=c.zones[i],b=c.zones[j]
 if(!a?.visited||!b?.visited||a===b||z.bio<5)return false
 const n=get(a,id),m=get(b,to)
 if(e.routes.length>=1000||!n||!m||!defs[n.kind].storage||!defs[m.kind].storage||n.key!==m.key)return false
 if(e.routes.some(r=>r.i===i&&r.id===id&&r.j===j&&r.to===to))return false
 z.bio-=5;e.routes.push({i,id,j,to,key:n.key,priority:1,count:0,rate:0});return true
}
export function freight(c){
 const e=ecosystem(c),moves=[],taken=new Map(),sent=new Map(),incoming=new Map()
 e.routes=e.routes.filter(r=>{
  const a=get(c.zones[r.i],r.id),b=get(c.zones[r.j],r.to)
  return a&&b&&defs[a.kind].storage&&defs[b.kind].storage&&a.key===r.key&&b.key===r.key
 })
 const limit=((e.rank[0]>=2?2:1)+(c.relics?.includes(5)?.5:0))*dt
 for(const r of [...e.routes].sort((a,b)=>b.priority-a.priority)){
  r.rate=0
  const z=c.zones[r.i],y=c.zones[r.j],a=get(z,r.id),b=get(y,r.to),k=r.key
  if(!r.priority||!live(z,a)||!live(y,b))continue
  const x=Math.min(limit-(sent.get(z)||0),a.inv[k]-a.reserve-(taken.get(a)||0),cap(k,b)-b.inv[k]-(incoming.get(b)||0))
  if(x<1e-7)continue
  sent.set(z,(sent.get(z)||0)+x);taken.set(a,(taken.get(a)||0)+x);incoming.set(b,(incoming.get(b)||0)+x)
  moves.push({a,b,k,x,food:k==='food'?a.food.map(v=>v*x/a.inv.food):null})
  r.count+=x;r.rate=x/dt
 }
 for(const {a,b,k,x,food} of moves){
  a.inv[k]-=x;b.inv[k]+=x
  if(food)food.forEach((v,i)=>{a.food[i]-=v;b.food[i]+=v})
 }
}
export function cultivate(c,z,w,signal){
 const e=ecosystem(c),local=z.nodes.filter(n=>defs[n.kind].yield&&live(z,n)&&n.feed>=.75&&!n.dormant)
 z.refined=0
 const species=new Set(local.map(n=>n.kind)).size
 const wild=z.wild??={size:0,kind:'colony',cool:0}
 const counts={}
 for(const n of local)if(n.pop>70)counts[n.kind]=(counts[n.kind]||0)+1
 let dominance=0
 for(const n of local){
  n.culture=(n.culture||0)+dt*(e.rank[2]>=3?2:1)
  if(n.culture>=120){
   n.culture=0
   const g=n.traits?.length===2&&e.rank[2]>=4?8:[0,1,2,3,4,5,6,7].find(i=>sites.some(a=>a.region===z.index&&a.gene===i)&&!e.genes.includes(i))
   if(g!=null&&!e.genes.includes(g)){
    e.genes.push(g);bulletin(e,genes[g][0]+' mutation banked');signal('mutation')
   }
  }
  const count=counts[n.kind]||0
  if(count>dominance){dominance=count;wild.kind=n.kind}
  if(n.traits?.includes(6)){
   const linked=z.links.some(l=>l.to===n.id&&l.key==='waste')
   if(linked){
    const x=Math.min(n.inv.waste,.16*dt,2*(cap('enzyme',n)-n.inv.enzyme))
    n.inv.waste-=x;n.inv.enzyme+=x*.5;z.refined+=x*.5
   }
   const source=!linked&&z.nodes.find(a=>a!==n&&a.inv.waste>0&&live(z,a)&&!defs[a.kind].storage&&dist(a,n)<4)
   if(source){const q=Math.min(source.inv.waste,.08*dt);source.inv.waste-=q;z.bio+=q*.5}
  }

 }
 if(species>=2&&e.rank[1]>=2)z.lining=clamp(z.lining+.04*dt)
 if(species>=3&&e.rank[1]>=4)for(const p of z.patches)p.strength=clamp(p.strength-.07*dt)
 const growth=dominance>=2&&species===1?.18*dominance:species>=2?-.32:-.055
 wild.size=clamp(wild.size+dt*(growth-(w.antibiotics<1?.4:0)-(local.some(n=>n.traits?.includes(8))?.5:0)))
 if(wild.size>0){
  const source=z.nodes.find(n=>n.kind==='collector'&&n.inv.water>0)
  const rival=wild.size/100*(e.rank[1]>=3?.5:1)
  if(source)source.inv.water=Math.max(0,source.inv.water-rival*.14*dt)
  z.lining=clamp(z.lining-rival*.14*dt)
 }
 if(wild.size>=70&&wild.cool<=z.time&&e.rank[3]<4){
  const neighbor=c.zones.find(a=>!!a.voyage===!!z.voyage&&a.visited&&Math.abs(a.index-z.index)===1&&(!a.wild||a.wild.size<45))
  if(neighbor){
   wild.size-=20;wild.cool=z.time+120
   neighbor.wild={size:(neighbor.wild?.size||0)+20,kind:wild.kind,cool:neighbor.time+120}
   bulletin(e,'Wild '+defs[wild.kind].name+' migrated from district '+(z.index+1)+' to '+(neighbor.index+1))
   signal('migration')
  }
 }
}
// Count live production, never the total already in a tank at launch.
export const contracts=[
 ['Steady hands','Meet the stability target through all four phases.',0],
 ['New blood','Keep a modified guild at 75% feed or better.',120],
 ['Supply run','Deliver units between districts by freight.',18],
 ['High road','Move units through elevated lines.',75],
 ['Shared table','Feed two different guilds in the same district at 75% or better.',90],
 ['Second stomach','Convert waste to enzyme in a Scavenger.',4],
 ['Double helix','Sustain a fed hybrid with two traits.',120],
 ['Immune memory','Keep all four linings above 80% and blooms below 15%.',150]
]
export function contract(e){
 const i=e.level%contracts.length,[name,desc,base]=contracts[i]
 return {name,desc,i,goal:Math.min(base*(i===2||i===3?2:1.25),Math.ceil(base*(1+.1*Math.floor(e.level/8)))),units:[1,4,6,7].includes(i)?'s':' units'}
}
function performance(c,i){
 const fed=n=>defs[n.kind].yield&&n.feed>=.75&&!n.dormant&&n.integrity>=20&&!n.paused
 switch(i){
  case 1:case 6:return c.zones.some(z=>z.nodes.some(n=>fed(n)&&n.traits?.length>=(i===1?1:2)))?dt:0
  case 2:return c.eco.routes.reduce((sum,r)=>sum+r.rate*dt,0)
  case 3:return c.zones.reduce((sum,z)=>sum+z.links.reduce((v,l)=>v+(l.raised?l.rate*dt:0),0),0)
  case 4:return c.zones.some(z=>new Set(z.nodes.filter(fed).map(n=>n.kind)).size>=2)?dt:0
  case 5:return c.zones.reduce((v,z)=>v+(z.refined||0),0)
  case 7:return c.zones.slice(0,4).every(z=>z.lining>=80&&z.bloom<=15)?dt:0
  default:return 0
 }
}
export function launch(c){
 const e=ecosystem(c)
 if(c.result!=='win'||e.run||c.trial!==null)return false
 e.run={work:0,time:0,hazard:e.level%4,good:0,lowest:100,goal:Math.min(85,67+2*e.level)}
 if(e.run.hazard===3)flare(c)
 return true
}
export function lifecycle(c,signal,diversity){
 const e=ecosystem(c)
 if(c.stage<2||c.trial!==null)return
 const awake=c.zones.slice(0,4).filter(z=>z.visited)
 e.age+=dt
 const health=awake.reduce((a,z)=>a+z.recovery,0)/Math.max(1,awake.length)
 e.health=clamp(e.health+(health-e.health)*dt/45)
 const r=e.run
 if(!r)return
 const objective=contract(e)
 r.work+=performance(c,objective.i)
 const worst=Math.min(...awake.map(z=>z.recovery))
 r.lowest=Math.min(r.lowest,worst);r.time+=dt
 if(worst>=r.goal&&diversity&&awake.every(z=>z.bloom<=30))r.good+=dt
 if(r.time%60===0&&r.time<240)r.hazard=(r.hazard+1)%4
 if(r.time%60===0&&r.time<240&&r.hazard===3)flare(c)
 if(r.time<240)return
 const win=r.work+.00001>=objective.goal&&r.good>=180&&worst>=r.goal&&diversity&&awake.every(z=>z.bloom<=30)
 e.records.unshift({level:e.level+1,work:r.work,good:r.good,lowest:r.lowest,win});e.records.length=Math.min(8,e.records.length)
 if(win){e.level++;e.best=Math.max(e.best,e.level);e.insight+=4;c.zones[c.at].bio+=30}
 e.run=null;signal(win?'mastered':'relapsed')
}
function flare(c){
 for(const z of c.zones.slice(0,4)){
  if(z.patches.length)z.patches[0].strength=clamp(z.patches[0].strength+15)
  else z.patches.push({id:z.sequence++,kind:'Island',x:2,z:4,strength:15,coat:0})
 }
}
