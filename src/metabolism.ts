import {tissueLoad} from './physiology.ts'
import {rush} from './reflex.ts'
import {defs,cap,parts,inputs,outputs,dt,eps,get,live,dist} from './sim.ts'
export const clamp=(v,max=100)=>Math.max(0,Math.min(max,v))
export const viable=n=>defs[n.kind].yield&&n.vitality>=55&&n.pop>=40&&n.feed>=.75&&!n.dormant
export const baseMix=[.45,.2,.1,.25]
export const waterRate=(s,w)=>w.water*(s.relics?.includes(1)?1.1:1)
export function supply(s,w){
 const collectors=s.nodes.filter(n=>n.kind==='collector'&&live(s,n))
 const food=w.food*dt,water=waterRate(s,w)*dt
 s.host+=food;s.waterIn+=water;s.supply=w
 if(!collectors.length){s.spilled+=food;s.discarded+=water;return}
 for(let n of collectors){
  let f=Math.min(food/collectors.length,60-n.inv.food),x=Math.min(water/collectors.length,40-n.inv.water)
  n.inv.food+=f;n.inv.water+=x
  for(let i=0;i<4;i++)n.food[i]+=f*w.mix[i]
  s.spilled+=food/collectors.length-f;s.discarded+=water/collectors.length-x
  n.spillRate=w.food/collectors.length-f/dt
 }
}
export function program(s,reg,r){
 const v=get(s,r.valve),a=get(s,r.sensor),d=defs[reg.kind]
 if(!d.controls||!s.nodes.includes(reg)||v?.kind!=='valve'||!a||![...inputs(a),...outputs(a)].includes(r.key)||s.nodes.some(n=>n!==reg&&n.rules.some(x=>x.valve===v.id)))return false
 let rules=reg.rules.filter(x=>x.valve!==v.id)
 if(rules.length>=d.controls||!(r.threshold>=0&&r.threshold<=125&&r.rate>=0&&r.rate<=2))return false
 reg.rules=[...rules,{...r,on:false,changed:-10}];return true
}
export function automate(s,w){
 for(let v of s.nodes)if(v.kind==='valve'){v.effective=v.threshold&&v.inv[v.key]<v.threshold?0:v.limit;v.reason='Manual baseline'}
 for(let n of s.nodes)if(n.rules.length&&live(s,n))for(let r of n.rules){
  let sensor=get(s,r.sensor),v=get(s,r.valve);if(!sensor||!v)continue
  if(v.manual){v.reason='Manual override';continue}
  const x=sensor.inv[r.key],margin=r.on?5:0
  const crisis=n.kind==='adaptive'&&s.hydration<45,forecast=n.kind==='adaptive'&&[w.id,w.next].includes(r.event)
  let on=crisis||forecast||(r.above?x>r.threshold-margin:x<r.threshold+margin)
  if(s.time-r.changed>=3&&on!==r.on){r.on=on;r.changed=s.time}
  v.reason=(crisis?'Emergency':forecast?'Forecast':r.key+' '+x.toFixed(1))+' · '+(r.on?'rule active':'normal')
  if(r.on)v.effective=crisis?2:r.rate
 }
}
export function transfer(s,w){
 const multiplier=rush(s,dt)?1.5:1
 const nodes=new Map(s.nodes.map(n=>[n.id,n])),groups=new Map(),room=new Map(),moves=[]
 for(let l of s.links){
  l.rate=0
  const a=nodes.get(l.from),b=nodes.get(l.to)
  if(!live(s,a)||!live(s,b))continue
  const k=l.key,id=a.id+':'+k,slot=b.id+':'+k
  let group=groups.get(id)
  if(!group){group={a,k,edges:[]};groups.set(id,group)}
  if(!room.has(slot))room.set(slot,Math.max(0,cap(k,b)-b.inv[k]))
  let rate=l.reinforced?3:s.mods.includes(0)?2.5:2
  if(l.raised&&s.research?.[0]>=1)rate*=1.5
  if(w.id==='pulse'&&!l.raised&&a.x*b.x<=0)rate*=.5
  if(b.kind==='merger'){
   if((s.links.find(q=>q.to===b.id)===l)===!!b.turn)group.late=true
   room.set(slot,Math.min(room.get(slot),2*dt*multiplier))
  }
  group.edges.push({l,b,slot,max:rate*dt*multiplier})
 }
 for(let {a,k,edges} of [...groups.values()].sort((x,y)=>Number(!!x.late)-Number(!!y.late))){
  let reserve=defs[a.kind].storage?a.reserve:0
  if(a.auto&&(a.kind==='vault'||s.mods.includes(11))&&['sleep','dry','stress'].includes(w.id))reserve=0
  let qty=Math.max(0,a.inv[k]-reserve),limit=a.kind==='valve'?a.effective??a.limit:a.kind==='vault'?3:defs[a.kind].pass?2:4
  const total=Math.min(qty,limit*dt*(a.kind==='valve'?1:multiplier))
  let left=total
  function offer(e,q){
   let x=Math.min(e.max,room.get(e.slot),q,left)
   if(x<=eps)return
   moves.push({a,b:e.b,l:e.l,k,x,food:k==='food'?a.food.map(v=>v*x/a.inv.food):null})
   room.set(e.slot,room.get(e.slot)-x);e.max-=x;left-=x
  }
  edges.forEach((e,i)=>offer(e,total*(edges.length===1?1:i?1-a.ratio:a.ratio)))
  if(a.spill)for(let e of edges)offer(e,left)
 }
 for(let {a,b,l,k,x,food} of moves){
  a.inv[k]=Math.max(0,a.inv[k]-x);b.inv[k]+=x
  if(food)food.forEach((v,i)=>{a.food[i]=Math.max(0,a.food[i]-v);b.food[i]+=v})
  l.last=a.last=s.time;l.count+=x;l.rate+=x/dt
  if(defs[a.kind].pass)a.rate+=x/dt
  if(k==='sugar'&&b.kind==='colony')s.sugar+=x
 }
 for(let n of s.nodes)if(n.kind==='merger')n.turn=1-n.turn
}
export function batch(n,input,out,scale){
 let q=scale,why='Working'
 for(let [k,r] of Object.entries(input))if(r>0&&n.inv[k]/r<q){q=n.inv[k]/r;why='Needs '+k}
 for(let [k,r] of Object.entries(out))if(r>0&&(cap(k,n)-n.inv[k])/r<q){q=(cap(k,n)-n.inv[k])/r;why=k+' full'}
 q=Math.max(0,q)
 for(let [k,r] of Object.entries(input))n.inv[k]=Math.max(0,n.inv[k]-r*q)
 for(let [k,r] of Object.entries(out))n.inv[k]+=r*q
 n.note=why;return q
}
export function metabolism(s,w,emit=()=>{}){
 const beforeDrain=s.drained,beforeSpill=s.spilled
 supply(s,w)
 if(s.research?.[0]>=4)s.bio+=(s.spilled-beforeSpill)*.15
 if(s.time%1===0)automate(s,w)
 for(let n of s.nodes)n.rate=0
 transfer(s,w)
 const boost=rush(s,dt)?1.5:1
 const sample={f:0,w:0,count:0,a:0,m:0,s:0},crowd=Math.max(.5,1-.1*Math.max(0,s.nodes.filter(viable).length-6))
 let vent=0,leak=0
 for(let n of s.nodes){
  const k=n.kind,d=defs[k],col=d.yield||d.defence
  if(col){sample.count++;n.feed=0}
  const trait=i=>n.traits?.includes(i)
  let harm=(s.pressure>75||s.bloom>70?.1:0)
  if(trait(4))harm*=.2
  n.integrity=clamp(n.integrity-harm*dt*(s.mods.includes(1)?.7:1))
  if(!live(s,n)){n.note=n.paused?'Paused':n.integrity<20?'Damaged':'Building';continue}
  const eff=(.4+.006*n.integrity)*n.suit*(col?1:boost)
  let input=d.input,out=d.out,q=0
  if(d.pass||d.controls||k==='collector'){
   n.note=d.controls?'Monitoring':k==='collector'?(n.spillRate>eps?'Food spilling':'Working'):n.rate?'Working':n.inv[n.key]<=eps?'Needs '+n.key:n.kind==='valve'&&n.effective===0?'Paused by valve':n.inv[n.key]<=n.reserve?'Reserved':'Output blocked'
   if(!harm&&(n.rate||d.controls||k==='collector'))n.integrity=clamp(n.integrity+.12*dt)
  }else if(d.sink){
   let left=d.sink*dt*eff
   for(let r of inputs(n)){
    let x=Math.min(n.inv[r],left,r==='sugar'?.35*dt*boost:Infinity)
    n.inv[r]-=x;left-=x;q+=x
    if(r==='mucus')sample.m+=x
    if(r==='scfa')sample.s+=x
    if(['sugar','lipid','amino'].includes(r))sample.a+=x
    if(r==='sugar')s.sugar+=x
    if(r==='waste'||r==='residual')s.drained+=x
    if(r==='fibre')s.discarded+=x
   }
   n.note=q?'Working':'Available'
  }else if(k==='digester'){
   const boosted=n.inv.enzyme>=.08*dt
   let rate=boosted?1.8*(s.mods.includes(2)?1.15:1):1.2
   if(s.research?.[0]>=3)rate*=1.12
   if(boosted)rate*=(s.index===7?1.3:1)*(s.relics?.includes(3)?1.12:1)
   input={food:rate,water:.05,...(boosted?{enzyme:.08}:{})}
   out=Object.fromEntries(parts.map((r,i)=>[r,n.inv.food>eps?rate*n.food[i]/n.inv.food:0]))
   q=batch(n,input,out,dt*eff)
   parts.forEach((r,i)=>n.food[i]=Math.max(0,n.food[i]-out[r]*q))
   q*=rate
  }else if(col){
   let demand=dt*w.demand
   let mixed=d.yield&&n.inv.mixed>eps&&(n.mixedFirst||Object.keys(input).some(r=>n.inv[r]<input[r]*demand))
   if(mixed){input={mixed:.45,water:.08};out={}}
   if(n.traits?.length)input={...input,water:input.water*(trait(0)?1.4:1)*(trait(1)?.5:1)*(trait(7)?1.2:1)}
   let water=Math.min(1,n.inv.water/(input.water*demand))
   const tolerance=trait(5)&&(s.pressure>55||w.demand>1)?1.2:1
   q=batch(n,input,out,demand*eff*tolerance*(trait(4)?1:w.antibiotics??1))
   if(trait(7))sample.m+=q*.06
   n.feed=Math.min(1,q/demand)
   sample.f+=n.feed;sample.w+=water
   let starve=(trait(2)?.25:1)*(water<.5?.6:.35)*(s.mods.includes(4)?.75:1)
   n.vitality=clamp(n.vitality+dt*(.45*n.feed-starve*(1-n.feed)))
   n.pop=clamp(n.pop+dt*(.30*n.feed-.18*(1-n.feed)))
   n.dormant=n.vitality<(n.dormant?30:20)
   if(n.dormant)n.note='Dormant · '+n.note
   s.fed+=q
   if(d.yield&&!n.dormant&&n.vitality>=45){
    let prev=Math.floor(s.bio)
    const synergy=trait(3)&&s.nodes.some(a=>a.kind!==k&&defs[a.kind].yield&&a.feed>=.75&&live(s,a)&&dist(n,a)<5)
    const bonus=(trait(0)?1.45:1)*(trait(1)?.88:1)*(synergy?1.3:1)*(trait(8)?1.35:1)
    s.bio+=q*d.yield*(s.relics?.includes(7)?1.15:1)*bonus*crowd*Math.min(1,n.vitality/70,n.pop/65)
    if(Math.floor(s.bio)>prev)emit('bio',n)
   }
  }else if(k==='beacon'&&n.charge>=100-eps)n.note='Charged'
  else{
   if(k==='fermenter'&&s.mods.includes(8))out={...out,gas:.14,scfa:.4}
   const charge=s.research?.[3]>=1?6.25:5
   q=batch(n,input,out,k==='beacon'?Math.min(dt*eff,(100-n.charge)/charge):dt*eff)
   if(k==='beacon')n.charge=clamp(n.charge+charge*q)
   if(k==='vent'){vent+=q;s.relief+=q}
   if(k==='fermenter'&&n.inv.gas>=12-eps){let x=.15*dt;n.inv.gas-=x;leak+=x;s.leaks+=x}
  }
  if(out.scfa&&q){
   let before=Math.floor(s.acids);s.acids+=out.scfa*q
   if(Math.floor(s.acids)>before)emit('acid',n)
  }
  if(q>eps){
   if(!harm)n.integrity=clamp(n.integrity+.12*dt)
   n.made+=q;n.rate=q/dt;n.last=s.time
  }
  n.blocked=/Needs|full|blocked|Damaged/.test(n.note)?n.blocked+dt:0
 }
 s.absorbed+=sample.a;s.mucus+=sample.m
 s.samples.push(sample);if(s.samples.length>60)s.samples.shift()
 const sum=(k,len=60)=>s.samples.slice(-len).reduce((v,a)=>v+a[k],0)
 let num=sum('count')||1,F=sum('f')/num,W=sum('w')/num,a=sum('a',40)/10,m=sum('m',40)/10,scfa=sum('s',40)/10
 s.metrics={F,W,a,m,scfa}
 s.hydration=clamp(s.hydration+dt*((30+65*W-s.hydration)/35+w.dry))
 s.nutrients=clamp(s.nutrients+dt*(20+65*F+Math.min(15,15*a)-s.nutrients)/30)
 let rate=.04+.30*(s.relics?.includes(4)?1.2:1)*Math.min(1,m/.25)*(s.mods.includes(6)?1.25:1)+.16*Math.min(1,scfa/.2)-.003*s.bloom-.002*Math.max(0,s.pressure-45)+(F>.8&&s.bloom<15?.12:0)
 s.lining=clamp(s.lining+rate*dt,m>0?100:Math.max(90,s.lining))
 tissueLoad(s,w,s.drained-beforeDrain)
 s.pressure=clamp(s.pressure+.35*leak-(s.relics?.includes(2)?.845:.65)*vent+dt*(w.pressure-.025*s.pressure-(s.nodes.some(n=>n.kind==='vent'&&live(s,n))?.15:0)))
}
