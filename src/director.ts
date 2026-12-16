import {incidents} from './physiology.ts'
import {defs,inputs,outputs,live,cap,get} from './sim.ts'
import {viable} from './metabolism.ts'
export const effects={
 ...Object.fromEntries(Object.entries(incidents).map(([id,e])=>[id,e[3]])),
 first:'A minute of food and water. Get the digester moving before the inlet fills.',
 breakfast:'Extra food and water. Give each nutrient an outlet.',
 water:'An extra unit of water per second. Fill a vacuole now.',
 pizza:'A quarter of the meal is lipid. Check the gland and tissue outlets.',
 fibre:'55% fibre. Check fermenter drainage and gas vents.',
 sleep:'Food falls to 35% and water to 65%. Open reserve lines.',
 pulse:'Links crossing the centre slow to half speed. Route around the centre or use local stores.',
 bloom:'One new nest in the Distal Barrier. Charge an immune beacon.',
 dry:'Only 35% water supply. Check recyclers and open reserve lines.',
 stress:'Colonies eat 10% more and pathogens grow faster. Check pressure.',
 dinner:'Extra food with 30% fibre. Split overflow before the meal arrives.',
 morning:'Water surges for 30 seconds. Refill your reserves.',
 forecast:'Check the reserves before the dinner rush.'
}
export function monitor(z){
 if(z.time%1!==0)return
 const sum=f=>z.nodes.reduce((x,n)=>x+f(n),0)
 const point=[
  z.recovery,z.bloom,z.hydration,z.pressure,z.lining,
  sum(n=>n.kind==='digester'?n.rate:0),sum(n=>n.kind==='collector'?n.spillRate||0:0),
  z.links.reduce((x,l)=>x+l.rate,0),sum(n=>viable(n)?1:0)
 ]
 const log=z.trace??=[]
 log.push(point.map(x=>Math.round(x*100)/100));if(log.length>90)log.shift()
 for(let l of z.links){
  l.history??=[]
  l.history.push(l.count-(l.lastCount??l.count));l.lastCount=l.count
  if(l.history.length>10)l.history.shift()
 }
}
export const throughput=l=>l.history?.length?l.history.reduce((a,b)=>a+b,0)/l.history.length:l.rate
export function diagnose(z,start){
 // Follow an unmet input backwards or a blocked output forwards. Never loop through a relay twice.
 let n=start,chain=[],key='',cause='',seen=new Set()
 for(let j=0;j<16;j++){
  if(!n||seen.has(n.id)){cause='Circular supply. Add a fresh input or drain.';break}
  chain.push(n.id);seen.add(n.id)
  const d=defs[n.kind]
  if(n.integrity<20){cause='Repair the damaged tissue.';break}
  if(n.paused){cause='Resume production.';break}
  if(n.ready>z.time){cause='Still growing.';break}
  if(n.kind==='valve'&&(n.effective??n.limit)===0){cause='Closed valve. Check the manual rate and neural rule.';break}
  if(d.storage&&n.reserve>=n.inv[n.key]&&n.reserve>0){cause='Reserve held. Lower the minimum or enable release.';break}
  const full=outputs(n).find(k=>n.inv[k]>=cap(k,n)-.01)
  const missing=inputs(n).find(k=>!(n.kind==='digester'&&k==='enzyme')&&!(n.traits?.includes(6)&&k==='waste')&&!(d.yield&&(k==='mixed'||k!=='water'&&n.inv.mixed>.1))&&n.inv[k]<.001)
  key=full||missing
  if(!key){cause=n.note||'Starting';break}
  const routes=z.links.filter(l=>l.key===key&&(full?l.from:l.to)===n.id)
  if(!routes.length){
   cause=full?'Route '+key+' to '+({gas:'a vent',waste:'a drain',residual:'a drain',fibre:'overflow or a fermenter',scfa:'a gland or healing socket',mucus:'a barrier socket',enzyme:'a beacon or digester'}[key]||'storage or tissue')+'.':'Connect a '+key+' input.'
   break
  }
  const next=routes.map(l=>get(z,full?l.to:l.from)).filter(a=>!seen.has(a.id))
  if(!next.length){cause=full?'Downstream capacity reached. Split off the surplus.':'Incoming '+key+' is too slow. Add storage or another source.';break}
  n=next.sort((a,b)=>a.integrity-b.integrity||b.blocked-a.blocked)[0]
  if(n.kind==='collector'&&!full){chain.push(n.id);cause='Intake limited. Store '+key+' during the next surge.';break}
  if(defs[n.kind].sink&&full){chain.push(n.id);cause='The outlet is saturated. Split the surplus to another sink.';break}
 }
 return {cause,chain}
}
export function urgent(z){
 return z.nodes.filter(n=>n.integrity<20||defs[n.kind].yield&&n.feed<.75&&n.note?.includes('Needs ')||n.blocked>=5&&n.rate<.001&&!defs[n.kind].storage&&!defs[n.kind].fixed&&n.note!=='Charged')
 .sort((a,b)=>a.integrity-b.integrity||b.blocked-a.blocked)
}
