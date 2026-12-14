export const defs = {
 collector:{name:'Collector',cost:7,height:2.75,r:1.08,outputs:['food'],inputs:[],period:1.1,recipe:'Catches food from passing meals.'},
 digester:{name:'Digester',cost:12,height:3.6,r:1.65,outputs:['sugar','fibre'],inputs:['food'],period:2.5,recipe:'Splits food into sugar and fibre.'},
 fermenter:{name:'Fermenter',cost:10,height:2.6,r:1.17,outputs:['gas'],inputs:['fibre'],period:2.4,recipe:'Ferments fibre into healing acids and gas.'},
 colony:{name:'Colony',cost:8,height:2.25,r:1.12,outputs:[],inputs:['sugar'],period:2.35,recipe:'Feeds on sugar. Earn 1 biomass every 3 meals.'},
 vent:{name:'Gas vent',cost:6,height:2.9,r:.82,outputs:[],inputs:['gas'],period:.94,recipe:'Clears gas from up to two fermenters.'}
}
export const colours={food:0xffbd3c,sugar:0xffe778,fibre:0xf283ff,gas:0x68eeff}
function species(kind,name,stage,cost,inputs,outputs,period,recipe,tint,height=2.55){
 defs[kind]={name,stage,cost,inputs,outputs,period,recipe,tint,height,r:1.05}
}
Object.assign(colours,{water:0x54ddff,protein:0xff8799,mixed:0xe0ff62,waste:0xce9141})
species('pump','Water pump',2,7,[],['water'],1,'Filters water for thirsty guilds and glands.',0x51dfff,3.1)
species('splitter','Amino mill',2,9,['food'],['protein'],1.4,'Extracts protein for a colony or beacon.',0xff8e81)
species('protein','Protein guild',2,10,['protein','water'],[],2.7,'Feeds on protein and water. Keeps the forest hydrated.',0xffb662,2.2)
species('press','Fibre press',3,9,['food'],['fibre'],1.15,'Separates fibre. Split the output between a guild and a fermenter.',0xd281fd)
species('fibre','Fibre guild',3,10,['fibre','water'],[],2.7,'Grows on soaked fibre. Supports the basin.',0xb1f05b,2.24)
species('beacon','Immune beacon',4,10,['protein'],[],3,'Charge with protein, then target a bloom from the atlas.',0xff526d,3.4)
species('gland','Mucus gland',4,10,['water'],['waste'],2,'Seals the lining with mucus. Needs a drain.',0xbcfc57,2.7)
species('drain','Drain',4,6,['waste'],[],1.3,'Drains waste to the outlet. Prevents toxic buildup.',0xffad55,1.74)
species('mixer','Meal blender',5,9,['food'],['mixed'],1.3,'Blends incoming food into mixed rations.',0xfbadcd)
species('vault','Reserve sac',5,12,['water','mixed'],[],1,'Stores 40 of each. Inspect to set automatic release.',0x90e4ff,3.2)
export const cost=kind=>defs[kind]?.cost||0
export const cap=key=>({food:8,sugar:5,fibre:6,gas:4,water:6,protein:6,mixed:6,waste:4})[key]
export const seeds=[ [1.13,2.175],[-4.56,3.8],[5.28,1.02],[.24,-4.1],[6.7,5.26],[-6.27,-4.75],[7.29,-4.9],[-2,9.95],[-8.52,1.7],[4,8.5] ]
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export function newGame(){
 let s={ver:3,time:0,nodes:[],links:[],bio:4,pts:0,total:0,acids:0,fed:0,relief:0,up:false,won:false,harvests:0,next:1,buds:seeds.map(([x,z])=>({x,z,ready:0})),speedTime:0}
 let a=add(s,'collector',-6.77,-2.43),b=add(s,'digester',-2.25,.1),c=add(s,'colony',3.47,-.98)
 a.base=b.base=c.base=true
 a.inv.food=4;b.inv.food=3;b.inv.sugar=2;c.inv.sugar=1
 connect(s,a,b);connect(s,b,c)
 return s
}
export function add(s,kind,x,z){
 let n={id:s.next++,kind,x,z,inv:Object.fromEntries(Object.keys(colours).map(k=>[k,0])),t:0,last:-30,made:0,turn:{},born:s.time-4,base:false}
 s.nodes.push(n);return n
}
export function valid(s,kind,p,player){
 if(!p||Math.hypot(p.x,p.z)>11.45-defs[kind].r)return 'Choose open pink ground'
 let r=defs[kind].r
 if(player&&(dist(player,p)<r+.57||dist(player,p)>13))return dist(player,p)>13?'Move closer':'Step back a little'
 if(s.nodes.some(n=>dist(n,p)<defs[n.kind].r+r+.28)||s.buds.some(n=>dist(n,p)<r+.53))return 'Find a little more space'
 if(s.bio<cost(kind))return 'Gather '+(cost(kind)-s.bio)+' more biomass'
 return ''
}
export function plant(s,kind,p,player){
 if(valid(s,kind,p,player))return
 s.bio-=cost(kind)
 let n=add(s,kind,p.x,p.z);n.born=s.time;return n
}
export function harvest(s,i){
 let bud=s.buds[i]
 if(!bud||bud.ready>s.time)return false
 bud.ready=s.time+26;s.bio+=6;s.harvests++;return true
}
export const get=(s,id)=>s.nodes.find(n=>n.id===id)
export function linkInfo(s,a,b){
 if(!a||!b||a===b)return {error:'Choose another organism'}
 for(const [src,dst] of [[a,b],[b,a]]){
   let key=defs[src.kind].outputs.find(k=>defs[dst.kind].inputs.includes(k))
   if(!key)continue
   let from=src.id,to=dst.id
   let same=s.links.find(l=>l.from===from&&l.to===to)
   if(same)return {same,from,to,key}
   if(dist(a,b)>18)return {error:'Too far apart · 18 m maximum'}
   if(s.links.filter(l=>l.from===from&&l.key===key).length>=2)return {error:'Both outlets in use'}
   if(s.links.filter(l=>l.to===to).length>=2)return {error:'Both inlets in use'}
   return {from,to,key}
 }
 return {error:'Incompatible · '+(defs[a.kind].outputs.join(' or ')||defs[a.kind].inputs[0])+' needed on the other end'}
}
export function connect(s,a,b){
 let q=linkInfo(s,a,b)
 if(q.same||q.error)return q
 let link={...q,id:s.next++,last:-15,count:0}
 s.links.push(link);return link
}
export function remove(s,n){
 if(!n||n.base)return false
 s.nodes=s.nodes.filter(m=>m!==n);s.links=s.links.filter(l=>l.to!==n.id&&l.from!==n.id)
 s.bio+=cost(n.kind);return true
}
export const period=(s,n)=>raw(s,n)/(n.kind==='collector'?(s.foodRate||1):n.kind==='pump'?(s.waterRate||1):n.boost?1.5:1)
const raw=(s,n)=>n.kind==='digester'&&s.up?1.25:n.kind==='collector'&&s.time%35>18&&!s.up?2.7:defs[n.kind].period
export function status(n){
 if(n.paused)return 'Paused'
 if(n.kind==='vault')return n.inv.water>=30&&n.inv.mixed>=30?'Stocked':'Filling'
 if(n.kind==='beacon'&&n.made>=4)return 'Charged'
 for(let k of defs[n.kind].outputs)if(n.inv[k]>=cap(k))return k+' full'
 for(let k of defs[n.kind].inputs)if(n.inv[k]===0)return 'Needs '+k
 return 'Working'
}
export function evolve(s){
 if(!s.pts||s.up)return false
 s.pts--;s.up=true;s.speedTime=s.time;return true
}
export const connected=(s,n,key)=>s.links.some(l=>l.key===key&&(l.from===n.id||l.to===n.id))
export function active(s,kind){
 return s.nodes.filter(n=>n.kind===kind&&s.time-n.last<8&&defs[n.kind].inputs.every(k=>connected(s,n,k))&&(kind!=='fermenter'||connected(s,n,'gas'))).length
}
export function health(s){
 if(s.recovery!=null)return Math.round(s.recovery)
 return s.won?100:Math.min(99,12+Math.min(10,s.fed*2)+Math.min(40,s.acids*2)+Math.min(10,s.relief*2)+(s.up?10:0)+Math.min(9,Math.max(0,active(s,'colony')-1)*9)+Math.min(8,Math.max(0,active(s,'fermenter')-1)*8))
}
export function tick(s,dt,emit=()=>{}){
 s.time+=dt
 for(let n of s.nodes){
  if(n.paused)continue
  if(status(n)==='Working'&&s.time-n.born>.65){
   n.t+=dt
   let dur=period(s,n)
   if(n.t>=dur){
    n.t-=dur;n.t=Math.min(n.t,dur);n.last=s.time;n.made++
    for(let k of defs[n.kind].inputs)n.inv[k]--
    for(let k of defs[n.kind].outputs)n.inv[k]++
    if(n.kind==='colony'){s.fed++;if(n.made%3===0){s.bio++;emit('bio',n)}}
    if(n.kind==='fermenter'){s.acids++;emit('acid',n)}
    if(n.kind==='vent'){s.relief++;emit('puff',n)}
   }
  }
  for(let k of defs[n.kind].outputs){
   if(!n.inv[k])continue
   let outs=s.links.filter(l=>l.from===n.id&&l.key===k)
   for(let j=0;j<outs.length;j++){
    let i=((n.turn[k]||0)+j)%outs.length,l=outs[i],next=get(s,l.to)
    if(s.time-l.last<.93||next.paused||next.inv[k]>=(next.kind==='vault'?40:2))continue
    next.inv[k]++;n.inv[k]--;l.last=s.time;l.count++;n.turn[k]=(i+1)%outs.length;emit('flow',l);break
   }
  }
 }
 if(s.acids>=4&&s.relief>0&&!s.up&&!s.pts){s.pts++;emit('point')}
 if(!s.won&&s.up&&s.acids>=20&&active(s,'colony')>=2&&active(s,'fermenter')>=2&&s.relief>=14){s.won=true;emit('win')}
}
export function goal(s){
 if(s.directive)return s.directive
 let count=(type,key)=>s.nodes.filter(n=>n.kind===type&&(!key||connected(s,n,key))).length
 let plan=(kind,key,target,slot,num,copy)=>{
  if(count(kind)<num){
   if(s.bio<cost(kind))return ['Gather green biomass',copy+' Each glowing cluster holds 6 biomass.','gather',s.bio+' / '+cost(kind)]
   return ['Grow '+(num>1?'another ':kind==='vent'?'a gas ':'a ')+(kind==='vent'?'vent':kind),copy+' Select '+slot+' and plant on clear ground.',kind]
  }
  if(count(kind,key)<num)return ['Link '+target,copy+' Select Link and tap both organisms.','link',key]
 }
 if(s.won)return ['Biome restored','Our little world is thriving. Keep growing it for as long as you like.','free']
 if(!s.harvests)return ['Gather biomass','The infection’s gone, but we lost most of our good microbes. Gather the green buds so we can feed the survivors.','gather']
 if(!s.nodes.some(n=>n.kind==='digester'&&connected(s,n,'food')))return ['Link collector to digester','No food is getting through. Use Link to reconnect the two.','link','food']
 if(!count('colony','sugar'))return ['Link digester to colony','Our little ones need sugar. Use Link to feed them.','link','sugar']
 let fix=plan('fermenter','fibre','digester to fermenter','4',1,'Fibre is backing up in the digester.')
 if(fix)return fix
 fix=plan('vent','gas','fermenter to vent','6',1,'Gas will stop fermentation. Give it a way out.')
 if(fix)return fix
 if(!s.up){
  if(s.pts)return ['Evolve your digesters','We’ve earned an adaptation. Use the glowing star to double digestion speed.','evolve']
  return ['Produce healing acids','Look at that flow! Four batches and a little gas relief will unlock an adaptation.','wait',Math.min(4,s.acids)+' / 4']
 }
 fix=plan('colony','sugar','digester to new colony','5',2,'A big meal is coming. One colony can’t eat all this sugar.')
 if(fix)return fix
 fix=plan('fermenter','fibre','digester to new fermenter','4',2,'We can digest twice as fast now. Let’s split that fibre.')
 if(fix)return fix
 let unvented=s.nodes.some(n=>n.kind==='fermenter'&&connected(s,n,'fibre')&&!connected(s,n,'gas'))
 if(unvented)return ['Link new fermenter to vent','Both fermenters can share one gas vent.','link','gas']
 if(s.acids>=20&&(active(s,'fermenter')<2||active(s,'colony')<2))return ['Balance the network','Keep two colonies and two vented fermenters fed. Check the flow panel for any missing links.','check']
 return ['Restore the biome','Keep both lines flowing for 20 healing acids and 14 gas releases.','wait',Math.min(20,s.acids)+' / 20']
}
