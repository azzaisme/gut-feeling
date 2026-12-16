import {legacy} from './legacy.ts'
import {accessible,project,maze,cell} from './frontier.ts'
import {genes,sites} from './ecology.ts'
import {requests} from './requests.ts'
import {campaign} from './campaign.ts'

export const slots=[1,2,3]
const lastKey='gut-feeling:v7:last-slot'
function key(i){
 if(!slots.includes(i))throw Error('Unknown slot')
 // Keep the original key for the first campaign so upgrading never needs a second copy.
 return i===1?'gut-feeling:v7':'gut-feeling:v7:slot-'+i
}
export function saves(storage){
 function raw(i){
  return storage.getItem(key(i))
 }
 function read(i){
  const token=raw(i)
  if(token===null)return {token,data:null}
  let data
  try{
   data=parseSave(token)
  }catch{return {token,broken:true,data:null}}
  return {token,data}
 }
 function write(i,data,expected){
  if(raw(i)!==expected)throw Error('This save changed in another tab. Reload to use its latest progress.')
  const token=JSON.stringify({...data,savedAt:Date.now()})
  storage.setItem(key(i),token)
  try{storage.setItem(lastKey,String(i))}catch{}
  return token
 }
 function current(){
  const last=Number(storage.getItem(lastKey))
  return [last,...slots].find(i=>slots.includes(i)&&read(i).data)||slots.find(i=>raw(i)===null)||1
 }
 return {read,write,current}
}
import {events} from './campaign.ts'
import {defs,resources,cap,get,inputs,outputs,upgrades} from './sim.ts'
export function parseSave(raw){
 const check=x=>{if(!x)throw Error('Invalid campaign')}
 function decode(text){
  check(typeof text==='string'&&text.length<8388608)
  return JSON.parse(text,(k,v)=>{
   check(!['__proto__','constructor','prototype'].includes(k)&&!/[<>"]/.test(k))
   if(typeof v==='number')check(Number.isFinite(v))
   if(typeof v==='string'&&k!=='checkpoint')check(!/[<>"]/.test(v))
   return v
  })
 }
 const a=decode(raw),positive=x=>Number.isSafeInteger(x)&&x>0
 function validate(c){
  check(Array.isArray(c.zones)&&c.version===7&&positive(c.stage)&&c.stage<=6&&(c.zones.length===Math.min(4,c.stage)||c.zones.length===12)&&accessible(c,c.at)&&Number.isInteger(c.at)&&c.zones[c.at])
  if(c.guildReset!=null)check(positive(c.guildReset.seconds)&&typeof c.guildReset.reason==='string'&&c.guildReset.reason.length<=256)
  if(c.shift!=null){
   const {walk,turn,checked}=c.shift
   check(Number.isFinite(walk)&&walk>=0&&walk<=1&&Number.isFinite(turn)&&turn>=0&&turn<=.24&&typeof checked==='boolean')
  }
  check(Number.isInteger(c.clock)&&Number.isInteger(c.seed)&&Number.isFinite(c.event.left)&&Object.hasOwn(events,c.event.id)&&['quiet','forecast','active','recovery'].includes(c.event.mode))
  check(c.trial===null||c.stage===6&&Number.isFinite(c.trial)&&c.trial>=-30&&c.trial<360)
  check(['','win','loss'].includes(c.result)&&c.seen&&typeof c.seen==='object')
  for(let k of ['zones','plans','prior','history','achieved','average','mods','reports','authored','taught'])check(Array.isArray(c[k]))
  check(c.mods.every(i=>Number.isInteger(i)&&upgrades[i])&&c.history.every(k=>typeof k==='string'&&/^[\w-]+$/.test(k)))
  check(c.authored.every(k=>Object.hasOwn(events,k))&&(c.result!=='loss'||Array.isArray(c.failed)))
  if(c.eco!=null){
   const e=c.eco,validGene=g=>Number.isInteger(g)&&!!genes[g]
   const unique=(xs,valid)=>Array.isArray(xs)&&xs.every(valid)&&new Set(xs).size===xs.length
   check([e.age,e.health,e.insight,e.level,e.best].every(x=>Number.isFinite(x)&&x>=0))
   check(e.health<=100&&[e.level,e.best,e.insight].every(Number.isSafeInteger))
   check(Array.isArray(e.rank)&&e.rank.length===4&&e.rank.every(r=>Number.isInteger(r)&&r>=0&&r<=4))
   check(unique(e.genes,validGene)&&unique(e.found,i=>Number.isInteger(i)&&sites[i]?.region<c.zones.length))
   check(e.track===-1||Number.isInteger(e.track)&&!!sites[e.track])
   check(Array.isArray(e.news)&&e.news.length<=6&&e.news.every(v=>typeof v==='string'))
   check(Array.isArray(e.routes)&&e.routes.length<=1000)
   for(const r of e.routes){
    check([r.i,r.j].every(i=>Number.isInteger(i)&&c.zones[i]?.visited)&&r.i!==r.j)
    check(positive(r.id)&&positive(r.to)&&resources.includes(r.key)&&[0,1,2].includes(r.priority))
    check([r.count,r.rate].every(x=>Number.isFinite(x)&&x>=0))
   }
   check(Array.isArray(e.records)&&e.records.length<=8&&e.records.every(a=>positive(a.level)&&typeof a.win==='boolean'&&Number.isFinite(a.good)&&Number.isFinite(a.lowest)&&Number.isFinite(a.work)))
   const r=e.run
   if(r!=null)check(c.result==='win'&&c.trial===null&&Number.isFinite(r.work)&&r.work>=0&&Number.isFinite(r.time)&&r.time>=0&&r.time<240&&Number.isFinite(r.good)&&r.good>=0&&r.good<=r.time&&Number.isFinite(r.lowest)&&r.goal===Math.min(85,67+e.level*2)&&[0,1,2,3].includes(r.hazard))
  }
  const valid=id=>Number.isInteger(id)&&requests[id]?.[1]<=c.stage
  if(c.medals!=null)check(Array.isArray(c.medals)&&c.medals.every(valid)&&new Set(c.medals).size===c.medals.length)
  if(c.job!=null){
   const j=c.job
   check(valid(j.id)&&!c.medals?.includes(j.id)&&Number.isFinite(j.work)&&j.work>=0&&j.work<requests[j.id][5]&&Number.isFinite(j.left)&&j.left>0&&j.left<=requests[j.id][6]&&typeof j.topology==='string'&&/^[0-9./]*$/.test(j.topology))
  }
  if(c.receipt!=null)check(valid(c.receipt.id)&&typeof c.receipt.ok==='boolean'&&Number.isFinite(c.receipt.work))
  function machine(n){
   check(positive(n.id)&&Object.hasOwn(defs,n.kind)&&defs[n.kind].stage<=c.stage&&Number.isFinite(n.x)&&Number.isFinite(n.z)&&resources.includes(n.key))
   if(defs[n.kind].select)check(defs[n.kind].select.includes(n.key))
  }
  function inventory(n,box=false){
   check(n.food.length===4&&n.food.every(x=>Number.isFinite(x)&&x>=0)&&Math.abs(n.food.reduce((x,y)=>x+y,0)-n.inv.food)<1e-4)
   for(let k of resources)check(Number.isFinite(n.inv[k])&&n.inv[k]>=0&&n.inv[k]<=(box?125:cap(k,n))+.00001)
  }
  for(let p of c.plans){
   check(/^[\w -]{1,28}$/.test(p.name)&&p.nodes.length<=8&&p.links.length<=12)
   p.nodes.forEach(machine)
   for(let l of p.links)check(get(p,l.from)&&get(p,l.to)&&resources.includes(l.key))
  }
  check(c.finale===undefined||([0,1].includes(c.finale)&&c.result==='win'&&legacy(c).links===8&&legacy(c).count===40))
  const relics=c.relics??[]
  check(Array.isArray(relics)&&new Set(relics).size===relics.length&&relics.every(i=>Number.isInteger(i)&&i>=0&&i<8&&c.zones[i+4]?.voyage?.level>0))
  for(let [i,z] of c.zones.entries()){
   for(const k of ['heat','acidLoad','toxins'])check(z[k]===undefined||Number.isFinite(z[k])&&z[k]>=0&&z[k]<=100)
   check(z.cleaners===undefined||typeof z.cleaners==='boolean')
   z.relics=relics
   if(i<4)check(!z.voyage&&(!z.visited||i<c.stage))
   else{
    const v=z.voyage,l=v.level,p=project(i-4,l)
    check(v.relay===undefined||(v.relay===true&&l>=1&&c.result==='win'))
    check(Number.isInteger(l)&&l>=0&&l<=5&&typeof v.claimed==='boolean'&&relics.includes(i-4)===(l>0))
    check(Array.isArray(v.charted)&&v.charted.length===l+Number(v.claimed)&&v.charted.every(positive))
    check(Array.isArray(v.secrets)&&new Set(v.secrets).size===v.secrets.length&&v.secrets.every(n=>Number.isInteger(n)&&n>=0&&n<=l&&n<5))
    if(v.grafts!=null)check(Array.isArray(v.grafts)&&new Set(v.grafts).size===v.grafts.length&&v.grafts.every(n=>v.secrets.includes(n)))
    check(Number.isFinite(v.work)&&v.work>=0&&v.work<=(p?.work??0)&&(!v.claimed||!!p))
    check(Array.isArray(v.paid)&&v.paid.length===2&&v.paid.every((x,j)=>Number.isFinite(x)&&x>=0&&x<=(p?.goals[j]??0)+1e-6))
    if(v.route!=null){
     const m=maze(i-4,l),r=v.route
     check(z.visited&&!v.claimed&&p&&c.stage>=p.stage&&[r.x,r.z,r.yaw,r.pitch].every(Number.isFinite))
     check([r.x,r.z].every(x=>x>0&&x<m.size*cell)&&m.tiles[m.at(r.x,r.z)]===1)
     check(Array.isArray(r.visited)&&r.visited.length<=m.tiles.length&&r.visited.every(n=>Number.isInteger(n)&&m.tiles[n]===1))
     check(Array.isArray(r.lit)&&r.lit.every((n,j)=>n===m.seals[j])&&typeof r.cache==='boolean'&&r.cache===v.secrets.includes(l))
    }
   }
   check(Array.isArray(z.nodes)&&Array.isArray(z.links)&&Array.isArray(z.buds)&&Array.isArray(z.stash))
   check(z.buds.every(b=>[b.x,b.z,b.ready].every(Number.isFinite)))
   if(!i&&c.stage===1)check(z.nodes[1]?.kind==='digester'&&z.nodes[2]?.kind==='colony')
   check(z.index===i&&z.stage===c.stage&&z.nodes[0].kind==='collector'&&z.patches.length<=8&&z.buds.length===10)
   for(let k of ['bio','time','recovery','hydration','nutrients','lining','bloom','pressure','next'])check(Number.isFinite(z[k]))
   check(z.bio>=0&&Array.isArray(z.samples)&&Array.isArray(z.mods)&&Array.isArray(z.patches))
   if(z.wild!=null)check(['colony','protein','fibre'].includes(z.wild.kind)&&Number.isFinite(z.wild.size)&&z.wild.size>=0&&z.wild.size<=100&&Number.isFinite(z.wild.cool))
   if(z.chargeBuds!=null)check(Number.isInteger(z.chargeBuds)&&z.chargeBuds>=0&&z.chargeBuds<=3)
   if(z.reflex!=null)check(['rush','mend'].includes(z.reflex.kind)&&Number.isFinite(z.reflex.start)&&z.reflex.start<=z.time&&z.reflex.until===z.reflex.start+15)
   if(z.trace!=null)check(Array.isArray(z.trace)&&z.trace.length<=90&&z.trace.every(row=>Array.isArray(row)&&row.length===9&&row.every(Number.isFinite)))
   for(let l of z.links){
    if(l.history!=null)check(Array.isArray(l.history)&&l.history.length<=10&&l.history.every(Number.isFinite))
    check(Number.isFinite(l.count)&&(l.lastCount==null||Number.isFinite(l.lastCount)))
   }
   const ids=new Set()
   for(let n of [...z.nodes,...z.links]){check(positive(n.id)&&n.id<z.next&&!ids.has(n.id));ids.add(n.id)}
   const byId=new Map(z.nodes.map(n=>[n.id,n]))
   for(let n of z.nodes){
    machine(n);inventory(n)
    check(n.paid>=0&&n.paid<=defs[n.kind].cost)
    if(n.traits!=null)check(defs[n.kind].yield&&Array.isArray(n.traits)&&n.traits.length<=2&&new Set(n.traits).size===n.traits.length&&n.traits.every(i=>c.eco?.genes.includes(i))&&!(n.kind==='protein'&&n.traits.includes(6)))
    if(n.culture!=null)check(Number.isFinite(n.culture)&&n.culture>=0&&n.culture<120)
    if(n.generation!=null)check(positive(n.generation))
    for(let k of ['integrity','ready','made','vitality','pop','feed','charge','cool','reserve','ratio','limit','paid'])check(Number.isFinite(n[k]))
    for(let r of n.rules)check(byId.get(r.valve)?.kind==='valve'&&byId.has(r.sensor)&&resources.includes(r.key))
   }
   for(let n of z.stash)inventory(n,true)
   const lines=new Set()
   for(const l of z.links){
    const a=byId.get(l.from),b=byId.get(l.to)
    check(a&&b&&a!==b&&outputs(a).includes(l.key)&&inputs(b).includes(l.key))
    const signature=[l.from,l.to,l.key].join('/')
    check(!lines.has(signature));lines.add(signature)
    const price=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/5)*(l.reinforced?2:1)
    check(Number.isSafeInteger(l.paid)&&l.paid>=0&&l.paid<=price+(l.raised?3:0))
   }
   for(let p of z.patches)check(positive(p.id)&&Number.isFinite(p.strength)&&Number.isFinite(p.x)&&Number.isFinite(p.z))
   if(z.order)check(z.patches.some(p=>p.id===z.order.id))
   z.undo=null
  }
 }
 validate(a.book)
 for(let k of ['x','z','yaw','pitch'])check(Number.isFinite(a.player[k]))
 if(a.checkpoint){const c=decode(a.checkpoint);validate(c);check(c.stage===6&&c.trial===null&&!c.result);a.checkpoint=JSON.stringify(c)}
 else check(a.book.trial===null&&a.book.result!=='loss')
 if(a.underground!=null)check(typeof a.underground==='boolean'&&(!a.underground||a.book.zones[a.book.at].voyage?.route))
 check(a.quality>=.5&&a.quality<=2&&a.zoom>0&&a.zoom<=5)
 return a
}
