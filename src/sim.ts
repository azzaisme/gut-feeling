export const dt=.25,eps=1e-6
export const colours={food:0xffbd3c,sugar:0xffe778,amino:0xff77ca,lipid:0xff992a,fibre:0x99ec64,water:0x58dfff,enzyme:0xbf84ff,scfa:0x66ffd1,mucus:0xffefeb,gas:0xa6beff,waste:0xc48851,residual:0x93648d,mixed:0xeaffb0}
export const resources=Object.keys(colours),parts=['sugar','amino','lipid','fibre']
export const empty=()=>Object.fromEntries(resources.map(k=>[k,0]))
export const defs={}
const words=o=>Object.entries(o).map(([k,v])=>v+' '+k).join(' + ')
function def(k,name,stage,cost,skin,input={},out={},recipe='',options={}){
 const [r,height]={collector:[1.08,2.75],digester:[1.65,3.6],colony:[1.12,2.25],vent:[.82,2.9],fermenter:[1.17,2.6]}[skin]||[.91,2.55]
 const d=defs[k]={name,stage,cost,skin,input,out,r,height,period:1,inputs:Object.keys(input),outputs:Object.keys(out),recipe:recipe||words(input)+' → '+words(out)+' /s',...options}
 if(!['collector','digester','colony','vent','fermenter'].includes(k))d.tint=options.tint||[0x66ebff,0xee77fa,0xf5c454,0xaffc78,0xff8174,0x9e94ff][Object.keys(defs).length%6]
}
def('collector','Collector',1,8,'collector',{}, {},'Shares incoming meals and water at a marked inlet.',{outputs:['food','water'],pad:'inlet'})
def('digester','Digester',1,12,'digester',{food:1.2,water:.05},{},'1.2 food + 0.05 water/s → four nutrients. Enzyme boosts speed.',{inputs:['food','water','enzyme'],outputs:parts})
def('colony','Generalist',1,10,'colony',{sugar:.25,water:.12},{},'0.25 sugar + 0.12 water → up to 0.12 biomass/s',{yield:.12})
def('protein','Protein guild',2,12,'protein',{amino:.22,sugar:.08,water:.12},{waste:.1},'',{yield:.12,tint:0xffb662})
def('fibre','Fibre guild',2,12,'fibre',{fibre:.24,water:.12},{scfa:.1},'',{yield:.1,tint:0xb1f05b})
def('defence','Defensive colony',4,16,'colony',{sugar:.2,mucus:.1,water:.1},{},'0.2 sugar + 0.1 mucus + 0.1 water/s protects 10 m.',{defence:true})
def('absorb','Absorption node',2,8,'pump',{}, {},'Returns 0.35 nutrients/s to Gary.',{select:['sugar','amino','lipid'],sink:.35})
def('recycler','Water recycler',2,10,'pump',{waste:.4},{water:.25,residual:.15})
def('fermenter','Fermenter',3,15,'fermenter',{fibre:.6,water:.12},{scfa:.36,gas:.18,waste:.18})
def('enzyme','Enzyme gland',3,10,'press',{amino:.25,sugar:.10},{enzyme:.20,waste:.15})
def('vent','Gas vent',3,6,'vent',{gas:1},{},'Vents up to 1 gas/s at a gas pocket.',{pad:'gas'})
def('gland','Mucus gland',4,14,'gland',{lipid:.20,scfa:.20,water:.15},{mucus:.40,waste:.15})
def('beacon','Immune beacon',4,10,'beacon',{enzyme:.12,sugar:.15},{},'0.12 enzyme + 0.15 sugar/s → 5 charge/s.')
def('drain','Relief outlet',4,8,'drain',{}, {},'Removes 1.5 waste/s at an outlet.',{inputs:['waste','residual'],sink:1.5,pad:'waste'})
def('mixer','Nutrient mixer',5,14,'mixer',{sugar:.25,amino:.15,fibre:.15,water:.15},{mixed:.60,waste:.10})
for(const [k,name,stage,price,skin,desc] of [
 ['relay','Relay',1,2,'splitter','Extend a line by 18 m.'],['fork','Distributor',1,3,'splitter','Two equal branches with spillover.'],['vacuole','Vacuole',1,6,'vault','40 units. Set how much to retain.'],['splitter','Splitter',2,4,'splitter','Adjust branch ratio and overflow.'],['merger','Merger',2,4,'press','Combine two matching inputs fairly.'],['valve','Routing valve',3,5,'pump','Set rate, threshold or neural control.'],['vault','Reserve vault',5,15,'vault','100 units with a configurable reserve.']
])def(k,name,stage,price,skin,{}, {},desc,{select:resources,pass:true,storage:k==='vault'?100:k==='vacuole'?40:0,branches:['fork','splitter'].includes(k)?2:1,r:.68,height:2.1})
for(let a of [false,true])def(a?'adaptive':'regulator',a?'Adaptive regulator':'Regulator',a?6:5,a?20:12,'beacon',{}, {},a?'Forecast control for eight valves.':'Buffer control for four valves.',{controls:a?8:4})
for(let [k,name,stage,inputs,sink] of [['uptake','Tissue uptake',1,['sugar','amino','lipid'],.6],['overflow','Fibre overflow',1,['fibre'],.6],['outlet','Waste drain',1,['waste','residual'],.3],['repair','Barrier socket',4,['mucus'],.5],['healing','SCFA socket',3,['scfa'],.6]])def(k,name,stage,0,'drain',{}, {},'Tissue sink · '+sink+'/s',{inputs,sink,fixed:true,r:.52,height:1.22,tint:colours[inputs[0]]})
export const upgrades=[
 ['Membranes +25%',1,1],['Damage −30%',2,1],['Enzyme speed +15%',2,3],['Storage +25%',2,1],['Starvation damage −25%',2,1],['Growth time −30%',1,1],['Mucus repair +25%',2,4],['Immune cooldown −20%',2,4],['Convert 0.04 gas/s to SCFA',2,3],['Forecast +20 s',2,2],['Link range +5 m',2,1],['Automatic vacuole release',2,5]]
export const get=(s,id)=>s.nodes.find(n=>n.id===id),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),cost=k=>defs[k]?.cost||0
export const health=s=>Math.round(s.recovery),status=n=>n.paused?'Paused':n.integrity<20?'Damaged':n.note||'Building'
export const inputs=n=>defs[n.kind].select?[n.key]:[...defs[n.kind].inputs,...(defs[n.kind].yield?['mixed']:[]),...(n.traits?.includes(6)?['waste']:[])]
export const outputs=n=>defs[n.kind].pass?[n.key]:n.traits?.includes(6)?[...defs[n.kind].outputs,'enzyme']:defs[n.kind].outputs
export const cap=(k,n)=>n.kind==='collector'?(k==='food'?60:40):defs[n.kind].storage?(n.capacity||defs[n.kind].storage):12
export const connected=(s,n,key)=>s.links.some(l=>l.key===key&&(l.from===n.id||l.to===n.id))
export const live=(s,n)=>!n.paused&&n.integrity>=20&&s.time>=n.ready
export const pads={inlet:[[-6.5,-2.5],[6,-4]],gas:[[6,4],[-5,6]],waste:[[-7,4],[6,-6]]}
export const seeds=[[1,2.5],[-4.5,4],[5,1],[0,-4],[7.5,5],[-6,-5],[7.5,-3],[-2,8],[-8,1],[4,7]]
export function add(s,kind,x,z,key='water',base=true){
 const d=defs[kind]
 let n={id:s.next++,kind,x,z,key:d.select&&!d.select.includes(key)?d.select[0]:key,inv:empty(),food:[0,0,0,0],base,paid:base?0:d.cost,born:s.time-(base?4:0),ready:s.time+(base?0:(s.mods.includes(5)?.7:1)*(d.r>1?2:1)),last:-100,made:0,rate:0,integrity:100,vitality:35,pop:20,dormant:false,feed:0,charge:0,cool:0,reserve:0,ratio:.5,spill:true,limit:2,yaw:0,rules:[],blocked:0,turn:0,suit:kind==='fibre'&&s.index<2?.9:kind==='protein'&&!s.index?.85:1}
 s.nodes.push(n);return n
}
export function sockets(s){
 for(const [kind,x,z] of [['uptake',-3,-8.5],['uptake',3,-8.5],['uptake',-7,-6],['overflow',0,-9.5],['outlet',-8.5,3],['healing',8.5,0],['repair',7,6.5]])
 if(defs[kind].stage<=s.stage&&!s.nodes.some(n=>n.x===x&&n.z===z))add(s,kind,x,z)
}
export function newGame(i=0,stage=1){
 const s={index:i,stage,mods:[],next:1,nodes:[],links:[],stash:[],bio:45,time:0,harvests:0,fed:0,acids:0,relief:0,absorbed:0,spilled:0,leaks:0,host:0,waterIn:0,discarded:0,buds:seeds.map(([x,z])=>({x,z,ready:0})),sugar:0,up:false,speedTime:0}
 const a=add(s,'collector',-6.5,-2.5)
 if(!i){
  const d=add(s,'digester',-2,0),g=add(s,'colony',3.5,-1),f=add(s,'fork',-4,2)
  a.inv.water=20;d.inv.sugar=12;g.inv.sugar=8
  for(let [u,v,k] of [[a,f,'water'],[f,d,'water'],[f,g,'water'],[d,g,'sugar']])connect(s,u,v,k,false,true)
 }
 sockets(s);return s
}
export function valid(s,k,p,player){
 const d=defs[k]
 if(!d||d.fixed||d.stage>s.stage)return 'Locked until chapter '+d?.stage
 if(!p||Math.hypot(p.x,p.z)>10.8-d.r)return 'Choose open ground'
 if(player&&(dist(player,p)<d.r+.5||dist(player,p)>(player.reach||12)))return 'Step back or move closer'
 if(d.pad&&!pads[d.pad].some(([x,z])=>dist(p,{x,z})<=.95))return 'Use a marked '+d.pad+' pad'
 if(s.nodes.some(n=>dist(n,p)<defs[n.kind].r+d.r+.12)||s.buds.some(n=>dist(n,p)<d.r+.38)||[[8.5,0],[7,6.5]].some(([x,z])=>dist({x,z},p)<d.r+.65))return 'Occupied space'
 if(s.bio<d.cost)return 'Need '+Math.ceil(d.cost-s.bio)+' more biomass'
 return ''
}
export function plant(s,k,p,player,key){
 if(valid(s,k,p,player))return
 s.bio-=cost(k)
 let n=add(s,k,p.x,p.z,key,false);n.yaw=p.yaw||0;s.undo={type:'build',id:n.id,time:s.time};return n
}
export function harvest(s,i){
 let b=s.buds[i];if(!b||b.ready>s.time)return false
 s.chargeBuds=Math.min(3,(s.chargeBuds||0)+1);b.ready=s.time+(s.relics?.includes(0)?37:45);s.bio+=6;s.harvests++;return true
}
export function linkInfo(s,a,b,want='',reinforced=false){
 if(!a||!b||a===b)return {error:'Pick two different organisms'}
 let error='No matching ports'
 for(const [u,v] of [[a,b],[b,a]])for(let k of outputs(u)){
  if(want&&want!==k||!inputs(v).includes(k))continue
  const same=s.links.find(l=>l.from===u.id&&l.to===v.id&&l.key===k)
  if(same){if(want)return {same};continue}
  let length=dist(u,v),paid=Math.ceil(length/5)*(reinforced?2:1)
  if(length>(s.mods.includes(10)?23:18))return {error:'Too far · use a relay'}
  if(reinforced&&s.stage<5)return {error:'Reinforcement unlocks in chapter 5'}
  if(s.links.filter(l=>l.from===u.id&&l.key===k).length>=(defs[u.kind].branches||1)){error=k+' output occupied · add a distributor';continue}
  if(s.links.filter(l=>l.to===v.id&&(l.key===k||v.kind==='uptake')).length>=(v.kind==='merger'?2:1)){error=k+' input occupied';continue}
  return {from:u.id,to:v.id,key:k,length,paid,reinforced}
 }
 const same=s.links.find(l=>l.from===a.id&&l.to===b.id||l.from===b.id&&l.to===a.id)
 return same&&!want?{same}:{error}
}
export function connect(s,a,b,k='',reinforced=false,gift=false){
 let q=linkInfo(s,a,b,k,reinforced)
 if(q.error||q.same)return q
 if(gift)q.paid=0
 if(s.bio<q.paid)return {error:'Need '+q.paid+' biomass for membrane'}
 s.bio-=q.paid
 let l={...q,id:s.next++,born:gift?-10:s.time,last:-100,count:0,rate:0}
 s.links.push(l);if(!gift)s.undo={type:'link',id:l.id,time:s.time};return l
}
export function unlink(s,id){
 let l=s.links.find(l=>l.id===id);if(!l)return
 s.bio+=l.paid;s.links=s.links.filter(q=>q!==l);s.undo={type:'unlink',l,time:s.time}
}
export function remove(s,n){
 if(!n||n.base||!s.nodes.includes(n))return false
 const links=s.links.filter(l=>l.from===n.id||l.to===n.id)
 for(const l of links)unlink(s,l.id)
 s.nodes=s.nodes.filter(q=>q!==n)
 s.bio+=n.paid
 const stored=resources.some(k=>n.inv[k]>eps)
 if(stored)s.stash.push({id:n.id,inv:n.inv,food:n.food})
 const affected=[]
 for(const q of s.nodes){
  if(!q.rules.some(r=>r.valve===n.id||r.sensor===n.id))continue
  const before=q.rules
  q.rules=q.rules.filter(r=>r.valve!==n.id&&r.sensor!==n.id)
  affected.push({id:q.id,before,after:q.rules.slice()})
 }
 s.undo={type:'remove',n,links,affected,stored,time:s.time};return true
}
export function undo(s){
 let a=s.undo;if(!a||s.time-a.time>10)return false
 if(a.type==='link')unlink(s,a.id)
 else if(a.type==='build')remove(s,get(s,a.id))
 else if(a.type==='unlink'||a.type==='remove'){
  let ls=a.links||[a.l],price=(a.n?.paid||0)+ls.reduce((v,l)=>v+l.paid,0)
  if(s.bio<price)return false
  if(a.n){
   const box=a.stored?s.stash.find(x=>x.id===a.n.id):a.n
   if(!box)return false
   // A sensor or regulator may have freed a valve that now has a new owner.
   const restored=new Set(a.n.rules.map(r=>r.valve))
   for(const {id,before,after} of a.affected){
    const current=get(s,id)?.rules
    if(current?.length!==after.length||after.some((r,i)=>r!==current[i]))return false
    for(const r of before)if(!after.includes(r))restored.add(r.valve)
   }
   if(s.nodes.some(q=>q.rules.some(r=>restored.has(r.valve))))return false
   if(a.stored)s.stash=s.stash.filter(x=>x!==box)
   s.nodes.push({...a.n,inv:box.inv,food:box.food})
   for(const rule of a.affected)get(s,rule.id).rules=rule.before
  }
  s.bio-=price;s.links.push(...ls)
 }else return false
 s.undo=null;return true
}
export function reclaim(s,n){
 for(let a of s.stash)for(let k of inputs(n)){
  const x=Math.min(a.inv[k],cap(k,n)-n.inv[k]);if(x<=0)continue
  if(k==='food')for(let i=0;i<4;i++){let f=a.food[i]*x/a.inv.food;a.food[i]-=f;n.food[i]+=f}
  a.inv[k]-=x;n.inv[k]+=x
 }
 s.stash=s.stash.filter(a=>resources.some(k=>a.inv[k]>eps));s.undo=null
}
export function configure(n,settings){
 for(let k of ['ratio','spill','limit','reserve','manual','threshold','yaw','mixedFirst','auto'])if(settings[k]!==undefined)n[k]=settings[k]
}
export function blueprint(s,ids,name){
 let nodes=ids.map(id=>get(s,id)).filter(n=>n&&!defs[n.kind].fixed&&!n.base)
 if(!nodes.length||nodes.length>8)throw Error('Select 1–8 player-grown organisms')
 let links=s.links.filter(l=>nodes.some(n=>n.id===l.from)&&nodes.some(n=>n.id===l.to))
 if(links.length>12)throw Error('Maximum 12 links')
 return {name,nodes:nodes.map(n=>{let {kind,key,id,x,z}=n,a={kind,key,id,x:x-nodes[0].x,z:z-nodes[0].z};configure(a,n);return a}),links:links.map(({from,to,key,reinforced,raised})=>({from,to,key,reinforced,raised}))}
}
export function stamp(s,plan,x,z,player){
 if(s.stage<3)throw Error('Unlocks in chapter 3')
 let q=structuredClone(s),map={}
 for(let a of plan.nodes){
  let p={x:x+a.x,z:z+a.z},problem=valid(q,a.kind,p,player)
  if(problem)throw Error(defs[a.kind].name+' · '+problem)
  let n=plant(q,a.kind,p,player,a.key);configure(n,a);map[a.id]=n
 }
 for(let l of plan.links){
  let r=connect(q,map[l.from],map[l.to],l.key,l.reinforced);if(!r.id)throw Error(r.error||'Duplicate')
  if(l.raised){if(q.bio<3)throw Error('Need 3 biomass for raised line');q.bio-=3;r.paid+=3;r.raised=true}
 }
 q.undo=null;return q
}
