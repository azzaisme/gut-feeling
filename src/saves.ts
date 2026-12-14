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
   data=JSON.parse(token)
   const b=data.book
   if(b.version!==7||!b.zones[b.at]?.nodes||!b.seen||!b.history||!data.player||!Number.isInteger(b.stage))throw Error()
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
  check(typeof text==='string'&&text.length<2097152)
  return JSON.parse(text,(k,v)=>{
   check(!['__proto__','constructor','prototype'].includes(k)&&!/[<>"]/.test(k))
   if(typeof v==='number')check(Number.isFinite(v))
   if(typeof v==='string'&&k!=='checkpoint')check(!/[<>"]/.test(v))
   return v
  })
 }
 const a=decode(raw),positive=x=>Number.isSafeInteger(x)&&x>0
 function validate(c){
  check(c.version===7&&positive(c.stage)&&c.stage<=6&&c.zones.length===Math.min(4,c.stage)&&Number.isInteger(c.at)&&c.zones[c.at])
  check(Number.isInteger(c.clock)&&Number.isInteger(c.seed)&&Number.isFinite(c.event.left)&&Object.hasOwn(events,c.event.id)&&['quiet','forecast','active','recovery'].includes(c.event.mode))
  check(c.trial===null||c.stage===6&&Number.isFinite(c.trial)&&c.trial>=-30&&c.trial<360)
  check(['','win','loss'].includes(c.result)&&c.seen&&typeof c.seen==='object')
  for(let k of ['zones','plans','prior','history','achieved','average','mods','reports','authored','taught'])check(Array.isArray(c[k]))
  check(c.mods.every(i=>Number.isInteger(i)&&upgrades[i])&&c.history.every(k=>typeof k==='string'&&/^[\w-]+$/.test(k)))
  check(c.authored.every(k=>Object.hasOwn(events,k))&&(c.result!=='loss'||Array.isArray(c.failed)))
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
  for(let [i,z] of c.zones.entries()){
   check(z.index===i&&z.stage===c.stage&&z.nodes[0].kind==='collector'&&z.patches.length<=8&&z.buds.length===10)
   for(let k of ['bio','time','recovery','hydration','nutrients','lining','bloom','pressure','next'])check(Number.isFinite(z[k]))
   check(z.bio>=0&&Array.isArray(z.samples)&&Array.isArray(z.mods)&&Array.isArray(z.patches))
   if(z.chargeBuds!=null)check(Number.isInteger(z.chargeBuds)&&z.chargeBuds>=0&&z.chargeBuds<=3)
   if(z.reflex!=null)check(['rush','mend'].includes(z.reflex.kind)&&Number.isFinite(z.reflex.start)&&z.reflex.start<=z.time&&z.reflex.until===z.reflex.start+15)
   if(z.trace!=null)check(Array.isArray(z.trace)&&z.trace.length<=90&&z.trace.every(row=>Array.isArray(row)&&row.length===9&&row.every(Number.isFinite)))
   for(let l of z.links){
    if(l.history!=null)check(Array.isArray(l.history)&&l.history.length<=10&&l.history.every(Number.isFinite))
    check(Number.isFinite(l.count)&&(l.lastCount==null||Number.isFinite(l.lastCount)))
   }
   const ids=new Set()
   for(let n of [...z.nodes,...z.links]){check(positive(n.id)&&n.id<z.next&&!ids.has(n.id));ids.add(n.id)}
   for(let n of z.nodes){
    machine(n);inventory(n)
    for(let k of ['integrity','ready','made','vitality','pop','feed','charge','cool','reserve','ratio','limit','paid'])check(Number.isFinite(n[k]))
    for(let r of n.rules)check(get(z,r.valve)?.kind==='valve'&&get(z,r.sensor)&&resources.includes(r.key))
   }
   for(let n of z.stash)inventory(n,true)
   for(let l of z.links)check(outputs(get(z,l.from)).includes(l.key)&&inputs(get(z,l.to)).includes(l.key)&&Number.isFinite(l.paid))
   for(let p of z.patches)check(positive(p.id)&&Number.isFinite(p.strength)&&Number.isFinite(p.x)&&Number.isFinite(p.z))
   if(z.order)check(z.patches.some(p=>p.id===z.order.id))
   z.undo=null
  }
 }
 validate(a.book)
 for(let k of ['x','z','yaw','pitch'])check(Number.isFinite(a.player[k]))
 if(a.checkpoint){const c=decode(a.checkpoint);validate(c);check(c.stage===6&&c.trial===null&&!c.result);a.checkpoint=JSON.stringify(c)}
 else check(a.book.trial===null&&a.book.result!=='loss')
 check(a.quality>=.5&&a.quality<=2&&a.zoom>0&&a.zoom<=5)
 return a
}
