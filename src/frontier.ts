import {surge} from './rhythm.ts'
import {defs,dt,live} from './sim.ts'
// Northbound routes branch off the original four. Indices stay stable in saves.
export const frontiers=[
 ['Amber Narrows',0,1,0xffbd57,'Long syrup tides. Food alternates between surges and lean spells.','Buds regrow 8 seconds faster.','Sugar bells','The amber still holds a map of the first colony.'],
 ['Dewdrop Delta',1,1,0x55ffe1,'Twice the usual water. Food is scarce.','Collectors receive 10% more water.','Tide pearls','The droplets remember a river that ran uphill.'],
 ['Cinder Pits',2,2,0xff795e,'Pressure builds continuously. Vent it or lose integrity.','Working vents remove 30% more pressure.','Ember seeds','Every vent points toward a buried furnace.'],
 ['The Lantern Choir',3,2,0xe891ff,'Low light. Enzyme-fed digesters get a second burst.','Enzyme boosts digestion by another 12%.','Choir lights','The choir is a distress call from the barrier.'],
 ['Silk Reservoir',1,3,0xaadfff,'Thirsty colonies. Water pulses once a minute.','Mucus repairs lining 20% faster.','Silk knots','A torn membrane is holding back the tide.'],
 ['Marrow Market',0,3,0xff93b4,'Protein feasts. Lipid is scarce. Keep a route open for surplus amino.','Regional cargo capacity rises by 0.5/s.','Trade seals','The last freight manifest lists a missing district.'],
 ['Quarantine Reef',3,4,0xbcff5c,'Bloom regrows around damaged tissue. Maintain a defensive colony.','Defensive colonies suppress patches 20% faster.','Spore lanterns','The reef grew over a sealed evacuation tunnel.'],
 ['The Quiet Heart',2,4,0xffe09a,'Alternating drought and pressure. Feed from storage.','All guilds earn 15% more biomass.','Heartbeats','The tunnel leads to the first beat the host ever took.']
].map(([name,skin,chapter,color,rule,reward,plural,story],i)=>({name,skin,chapter,color,rule,reward,plural,story,i,index:i+4,hex:'#'+color.toString(16)}))
export const rounds=[
 ['First contact',1],['Second wind',2],['Symbiosis',3],['Restoration',4],['Legacy',5]
]
// Each project needs a local expedition, a paid supply order and a working process.
// Storage must actually empty. A single unit can never satisfy two contracts.
const orders=[
 ['Amber cradle|sugar|water|digester','Crystal pantry|amino|lipid|protein','Bitter harvest|enzyme|sugar|enzyme','Glass orchard|mucus|water|gland','The last sweet tooth|mixed|enzyme|mixer'],
 ['Tidal nursery|water|sugar|colony','Rain catcher|water|amino|recycler','Salt exchange|scfa|fibre|fermenter','Flood barrier|mucus|lipid|gland','Monsoon stores|mixed|water|mixer'],
 ['Ash filter|lipid|water|digester','Carbon bank|waste|amino|protein','Pressure valve|gas|scfa|vent','Kiln lining|mucus|scfa|fermenter','Ember engine|enzyme|mixed|enzyme'],
 ['Silent chamber|amino|sugar|digester','First harmony|waste|water|recycler','Light organ|enzyme|lipid|enzyme','Call and response|enzyme|mucus|defence','Full chorus|mixed|scfa|mixer'],
 ['Winding room|water|fibre|digester','Silk loom|residual|sugar|recycler','Thread of life|scfa|water|fibre','Seal the breach|mucus|waste|gland','Suspension bridge|mixed|mucus|defence'],
 ['The manifest|amino|water|digester','Exchange house|waste|sugar|protein','Bonded warehouse|enzyme|amino|enzyme','Return shipment|mucus|enzyme|gland','Market festival|mixed|residual|mixer'],
 ['Triage camp|water|lipid|colony','Sterile spring|residual|water|recycler','Acid wash|scfa|gas|fermenter','Living shield|mucus|enzyme|defence','Open the cordon|mixed|mucus|gland'],
 ['Pulse finder|sugar|fibre|digester','Lost heartbeat|amino|waste|protein','The atrium|scfa|enzyme|vent','Memory chamber|mucus|water|defence','Homeostasis|mixed|mucus|mixer']
]
const quantity={water:34,sugar:22,amino:14,lipid:9,fibre:15,waste:9,residual:5,gas:9,scfa:12,mucus:13,enzyme:9,mixed:20}
export function project(i,level){
 const r=orders[i]?.[level]
 if(!r)return null
 const [name,a,b,kind]=r.split('|')
 return {name,keys:[a,b],kind,goals:[a,b].map(k=>Math.ceil(quantity[k]*(1+level*.35))),work:24+level*14,stage:Math.max(frontiers[i].chapter,rounds[level][1],defs[kind].stage)}
}
export const progress=(c,i)=>c.zones[i+4]?.voyage?.level||0
export const total=c=>frontiers.reduce((s,f)=>s+progress(c,f.i),0)
export function accessible(c,i){
 if(i<4)return i>=0&&i<c.stage&&!!c.zones[i]
 const f=frontiers[i-4]
 if(!f||f.chapter>c.stage)return false
 return i===4||i===5||progress(c,i-6)>0||c.zones[i]?.visited===true
}
export function exits(c){
 const i=c.at
 const next=i<4?[i-1,i<3?i+1:-1,4+i%2]:[i<6?i-4:i-2,i+2,(i-4)%4]
 return next.map(n=>accessible(c,n)?n:-1)
}
export function startSite(z){
 const i=z.index-4
 z.voyage={level:0,paid:[0,0],work:0,claimed:false,charted:[],secrets:[],route:null}
 // Rotate the feed side and wild buds, leaving the landing clear.
 const angle=.39+i*.83
 z.buds.forEach((p,j)=>{
  const a=angle+j*2.4,r=j%2?5.8:9.3
  p.x=r*Math.cos(a);p.z=r*Math.sin(a)
 })
 const n=z.nodes[0];n.x=i%2?6:-6.5;n.z=i%2?-4:-2.5
 z.visited=false
}
// A graft follows the northern route, looping back to the first district at its end.
export const graftTarget=i=>(i+2)%frontiers.length
export const graftCount=(c,i)=>c?.zones[4+(i+6)%frontiers.length]?.voyage?.grafts?.length||0
export function localWeather(z,w,c=null){
 if(!z.voyage)return w
 const i=z.index-4,peak=surge(z)
 const grafts=graftCount(c,i)
 if(grafts)w={...w,food:w.food*(1+.1*grafts),water:w.water*(1+.1*grafts)}
 switch(i){
 case 0:return {...w,food:w.food*(peak?2.2:.62)}
 case 1:return {...w,food:w.food*.68,water:w.water*2}
 case 2:return {...w,pressure:w.pressure+1.32}
 case 3:return {...w,demand:w.demand*.95}
 case 4:return {...w,water:w.water*(peak?2:.42),demand:w.demand*1.12}
 case 5:return {...w,mix:[.28,.45,.07,.2]}
 case 6:return {...w,growth:w.growth*1.6}
 case 7:return {...w,water:w.water*(peak?1.4:.46),pressure:w.pressure+(peak?2.4:.2)}
 }
 return w
}
export function advanceSite(z){
 const v=z.voyage,p=project(z.index-4,v.level)
 if(!p||p.stage>z.stage)return
 const worked=z.nodes.some(n=>n.kind===p.kind&&live(z,n)&&n.rate>.001)
 if(worked)v.work=Math.min(p.work,v.work+dt)
}
export function deliver(z,slot){
 const v=z.voyage,p=project(z.index-4,v.level)
 if(!p||p.stage>z.stage||![0,1].includes(slot))return 0
 const k=p.keys[slot]
 let amount=0
 for(const n of z.nodes){
  if(!defs[n.kind].storage||n.key!==k||!live(z,n))continue
  const x=Math.max(0,Math.min(p.goals[slot]-v.paid[slot],n.inv[k]-n.reserve))
  n.inv[k]-=x;v.paid[slot]+=x;amount+=x
 }
 return amount
}
export function complete(c){
 const z=c.zones[c.at],v=z.voyage
 if(!v)return false
 const i=z.index-4,p=project(i,v.level)
 if(!p||v.route||!v.claimed||v.work<p.work||c.stage<p.stage||p.goals.some((g,j)=>v.paid[j]+1e-6<g))return false
 v.level++;v.paid=[0,0];v.work=0;v.claimed=false
 z.bio+=24+v.level*6;c.points++;c.eco.insight+=2
 c.relics??=[];if(!c.relics.includes(i))c.relics.push(i)
 for(const a of c.zones)a.relics=c.relics
 return true
}
export function siteTask(z){
 const v=z.voyage,p=project(z.index-4,v.level)
 if(!p)return ['Sanctuary restored','All five projects complete. Choose another frontier with Y.','frontier']
 if(p.stage>z.stage)return [p.name,'Return to the core with M. Unlock chapter '+p.stage+' to continue here.','map']
 const need=p.keys.map((k,j)=>Math.floor(v.paid[j])+'/'+p.goals[j]+' '+k).join(' · ')
 return [p.name+'　'+(v.level+1)+'/5',(v.claimed?'Relic recovered':'Explore the hollow with Y')+' · '+need+' · '+defs[p.kind].name+' '+Math.floor(v.work)+'/'+p.work+'s','frontier']
}
// The maze is generated from the district and depth, independent of the campaign RNG.
export const cell=3.6
export function passageKey(bindings,code){
 const key=Object.keys(bindings||{}).find(k=>bindings[k]===code&&/^(Key[A-Y]|AltLeft|Space|Tab)$/.test(k))||code
 return key.replace(/^Key/,'').replace('AltLeft','Alt')
}
// Hollow plan. Preserve the original 3.6 m grid, 0.35 m player clearance,
// saved objective indices and every old walkable cell. Only remove internal walls.
// Odd axes run through cell centres. Each cut links existing walks at both ends.
export const passages=[
 'A long east–west seam through the amber',
 'Twin north–south channels',
 'Open bowls around the signals',
 'A cross of echoing corridors',
 'A ring around the reservoir',
 'A central trading hall',
 'Sheltered pockets around the cache and relic',
 'Diagonal chambers along the artery'
]
function carve(i,size,tiles,seals,cache,relic){
 const mid=2*Math.floor(size/4)+1,last=size-2
 function room(x,z,r){
  for(let a=Math.max(1,x-r);a<=Math.min(last,x+r);a++)
   for(let b=Math.max(1,z-r);b<=Math.min(last,z+r);b++)tiles[b*size+a]=1
 }
 function chamber(n){room(n%size,Math.floor(n/size),2)}
 if(i===2)seals.forEach(chamber)
 if(i===5)room(mid,mid,2+2*Math.floor(size/18))
 if(i===6){chamber(cache);chamber(relic)}
 for(let k=1;k<=last;k++){
  if(i===0||i===3)tiles[mid*size+k]=1
  if(i===3)tiles[k*size+mid]=1
  if(i===1||i===4)for(const j of [3,last-2]){
   tiles[k*size+j]=1
   if(i===4)tiles[j*size+k]=1
  }
  if(i===7&&k%2===1)room(k,k,1)
 }
}
export function maze(i,level){
 let seed=(i+1)*823+level*5077
 function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 const size=11+level*4+2*(i%2),tiles=new Uint8Array(size*size),start=size*(size-2)+1
 const stack=[start],ends=[],depth=new Map([[start,0]])
 tiles[start]=1
 while(stack.length){
  const n=stack.at(-1),opts=[-size,1,size,-1].filter(d=>{
   const m=n+2*d
   return m>size&&m<size*(size-1)&&Math.abs(m%size-n%size)<=2&&!tiles[m]
  })
  if(!opts.length){if(tiles[n-1]+tiles[n+1]+tiles[n+size]+tiles[n-size]===1&&n!==start)ends.push(n);stack.pop();continue}
  const d=opts[Math.floor(random()*opts.length)],next=n+2*d
  tiles[n+d]=tiles[next]=1;stack.push(next);depth.set(next,depth.get(n)+2)
 }
 const ordered=[...depth.keys()].sort((a,b)=>depth.get(b)-depth.get(a))
 const relic=ordered[0]
 const needed=2+Math.floor(level/2)
 const candidates=[...new Set([...ends,...ordered])].filter(n=>n!==start&&n!==relic)
 const cache=candidates.shift()
 const seals=candidates.slice(0,needed).sort((a,b)=>depth.get(a)-depth.get(b))
 carve(i,size,tiles,seals,cache,relic)
 const point=n=>({x:(n%size)*cell,z:Math.floor(n/size)*cell})
 const at=(x,z)=>Math.round(z/cell)*size+Math.round(x/cell)
 return {size,tiles,start,cache,seals,relic,point,at,level,i}
}
export function delve(z){
 const v=z.voyage,p=project(z.index-4,v.level)
 if(v.claimed||!p||z.stage<p.stage)return null
 const map=maze(z.index-4,v.level)
 v.route??={...map.point(map.start),visited:[],lit:[],cache:false,yaw:map.tiles[map.start+1]?-Math.PI/2:0,pitch:-.06}
 return map
}
export function explore(m,r){
 const n=m.at(r.x,r.z)
 if(!r.visited.includes(n))r.visited.push(n)
 return n
}
export function walkPassage(m,r,dx,dz){
 const safe=(x,z)=>[-.35,.35].every(a=>[-.35,.35].every(b=>m.tiles[m.at(x+a,z+b)]===1))
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.24))
 for(let j=0;j<steps;j++){
  if(safe(r.x+dx/steps,r.z))r.x+=dx/steps
  if(safe(r.x,r.z+dz/steps))r.z+=dz/steps
  explore(m,r)
 }
}
export function objective(m,r){
 const next=m.seals.find(n=>!r.lit.includes(n))
 return next??m.relic
}
export function attune(c,m,plantCache=false){
 const z=c.zones[c.at],v=z.voyage,r=v.route,n=explore(m,r)
 if(n===m.cache&&!r.cache){
  r.cache=true;v.secrets.push(v.level)
  if(plantCache){
   v.grafts??=[];v.grafts.push(v.level)
   return 'graft'
  }
  z.bio+=16;c.eco.insight++
  return 'cache'
 }
 if(plantCache)return 'empty'
 if(n===m.relic&&r.lit.length===m.seals.length){
  v.claimed=true;v.charted.push(r.visited.length);v.route=null
  return 'relic'
 }
 if(m.seals.includes(n)&&!r.lit.includes(n)){
  if(n!==objective(m,r))return 'locked'
  r.lit.push(n);return 'seal'
 }
 return 'empty'
}

import {valid,plant,connect,dist,pads} from './sim.ts'
// Grow on a copy so a failed placement or a shortfall never charges the player.
export function nursery(z,player=null){
 if(!z.voyage||z.links.length||z.nodes.some(n=>!n.base))return null
 const s=structuredClone(z),c=s.nodes[0],places=[]
 s.bio=1000
 for(let x=-7;x<=7;x+=.5)for(let z=-6;z<=5;z+=.5)places.push({x,z})
 places.sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))
 function grow(k,key){
  const p=places.find(p=>!valid(s,k,p)&&(!player||dist(p,player)>defs[k].r+.6)&&Object.values(pads).flat().every(([x,z])=>dist({x,z},p)>2))
  if(!p)throw Error('No room')
  return plant(s,k,p,null,key)
 }
 function wire(a,b,k){if(!connect(s,a,b,k).id)throw Error('No link')}
 const d=grow('digester'),water=grow('vacuole','water'),pair=project(z.index-4,0).keys
 wire(c,d,'food');wire(c,water,'water')
 const guild=[5,10].includes(z.index)?grow('colony'):null
 if(guild){
  const split=grow('fork','water')
  wire(water,split,'water');wire(split,guild,'water');wire(split,d,'water')
 }else wire(water,d,'water')
 const sinks=s.nodes.filter(n=>n.kind==='uptake')
 for(const k of ['sugar','amino','lipid','fibre']){
  let source=d
  if(pair.includes(k)){
   const box=grow('vacuole',k)
   if(guild&&k==='sugar'){
    source=grow('fork',k);wire(d,source,k);wire(source,guild,k)
   }
   wire(source,box,k)
  }else wire(d,guild&&k==='sugar'?guild:k==='fibre'?s.nodes.find(n=>n.kind==='overflow'):sinks.shift(),k)
 }
 const cost=1000-s.bio
 s.bio=z.bio-cost;s.undo=null
 return {cost,s}
}

// Explain the bottleneck on this district's actual network. Work can continue
// while the player explores, but the expedition board pauses the simulation.
export function supplyHint(z,key){
 const boxes=z.nodes.filter(n=>defs[n.kind].storage&&n.key===key)
 if(!boxes.length){
  const source=Object.values(defs).find(d=>d.stage<=z.stage&&d.outputs.includes(key)&&!d.pass)
  return (source?.name||'Supply')+' → '+key+' vacuole'
 }
 if(!boxes.some(n=>live(z,n)))return 'Check tank status in Production'
 if(boxes.some(n=>live(z,n)&&n.inv[key]>0))return 'Stock held in reserve'
 if(!boxes.some(n=>z.links.some(l=>l.to===n.id&&l.key===key)))return 'Connect the '+key+' supply'
 return 'Waiting for '+key
}
