import test from 'node:test'
import {launch,graft,discover,sites,research} from '../src/ecology.ts'
import assert from 'node:assert/strict'
import {campaign,openWorld,step,travel,attack,begin,ready,guilds,stock,weather,buy,respec} from '../src/campaign.ts'
import {layout} from '../src/plans.ts'
import {newGame,add,plant,linkInfo,connect,remove,unlink,undo,harvest,stamp,blueprint,resources,defs,cap} from '../src/sim.ts'
import {transfer,batch,automate,program,supply} from '../src/metabolism.ts'
const packet=(book,checkpoint=null)=>JSON.stringify({book,checkpoint,player:{x:0,z:6.66,yaw:0,pitch:0},quality:1,zoom:1})
import {parseSave,saves} from '../src/saves.ts'
function bounds(c){
 for(let z of c.zones)for(let n of z.nodes){
  for(let k of resources)assert.ok(n.inv[k]>=0&&n.inv[k]<=cap(k,n)+1e-6,n.kind+' '+k)
  assert.ok(Math.abs(n.food.reduce((a,b)=>a+b,0)-n.inv.food)<1e-5)
 }
}
test('six real stages, one immune dispatch, loss, checkpoint restore, autonomous win',()=>{
 let c=campaign();openWorld(c)
 function run(t,until=7){
  for(let j=0;j<t*4&&c.stage<until;j++){
   if(c.trial===null&&j%40===0)for(let i=0;i<10;i++)harvest(c.zones[c.at],i)
   step(c)
   if(c.stage===4&&!c.orders)for(let s of c.zones)if(s.patches.length&&attack(c,s.index,s.patches[0].id)){
    assert.equal(attack(c,s.index,s.patches[0].id),false)
    c=parseSave(packet(c)).book;break
   }
   if(j%80===0)bounds(c)
  }
 }
 for(let [i,p] of [0,1,2,2,3,0].entries()){
  let z=travel(c,p),{s}=layout(z,i,{x:0,z:6.66})
  assert.ok(s.bio>=0);c.zones[p]=s
  let target=[2,3,4,4,5,6][i]
  run(550,target);console.log(c.clock/4,c.stage,c.orders,stock(c));assert.equal(c.stage,target)
 }
 assert.equal(c.orders,1);assert.ok(ready(c));assert.ok(c.scfa>=35)
 let checkpoint=JSON.stringify(c)
 assert.ok(begin(c));for(let n of c.zones[1].nodes)n.paused=true
 run(390);assert.equal(c.result,'loss');assert.ok(c.failed.length)
 c=JSON.parse(checkpoint);assert.ok(begin(c));run(120)
 assert.equal(weather(c).id,'sleep')
 c=parseSave(packet(c,checkpoint)).book;run(90);assert.equal(weather(c).id,'dry')
 run(90);assert.equal(weather(c).id,'morning');run(90)
 assert.equal(c.result,'win');assert.equal(c.interventions,0);assert.equal(begin(c),false);bounds(c)
 // Keep the same factory and the same weather sequence. A strong factory alone
 // cannot complete the genetics contract, but a working graft can.
 assert.ok(launch(c));run(240)
 assert.equal(c.eco.level,1)
 const replay=JSON.stringify(c)
 assert.ok(launch(c));run(240);assert.equal(c.eco.level,1)
 assert.equal(c.eco.records[0].work,0)
 c=JSON.parse(replay)
 assert.ok(discover(c,sites[1],1));assert.ok(research(c,2))
 assert.ok(graft(c,c.zones[0].nodes[2],1));assert.ok(launch(c))
 run(95);c=parseSave(packet(c,checkpoint)).book;run(145)
 assert.equal(c.eco.level,2);assert.ok(c.eco.records[0].work>=120)
 bounds(c)

})
test('valid ports and proportional output limits',()=>{
 for(let d of Object.values(defs))for(let k of [...d.inputs,...d.outputs,...d.select||[]])assert.ok(resources.includes(k))
 let n=newGame().nodes[1];n.inv.water=1;n.inv.lipid=11.875
 assert.equal(batch(n,{water:2},{lipid:1,fibre:2},.25),.125)
 assert.deepEqual([n.inv.water,n.inv.lipid,n.inv.fibre],[.75,12,.25])
 assert.equal(batch(n,{water:2},{lipid:1},.25),0)
})
test('two collectors share a source, composition moves a single hop per tick',()=>{
 let s=newGame(),a=s.nodes[0],b=add(s,'collector',5,2),r=add(s,'relay',0,1,'food'),d=s.nodes[1]
 supply(s,{food:4,water:1,mix:[.1,.2,.3,.4]})
 assert.equal(a.inv.food+b.inv.food,1)
 connect(s,a,r,'food');connect(s,r,d,'food')
 transfer(s,{});assert.equal(d.inv.food,0);transfer(s,{})
 assert.deepEqual(d.food,[.05,.1,.15,.2]);assert.equal(r.inv.food,0)
})
test('refund and undo are exact, blueprint placement is atomic',()=>{
 let s=newGame(1,3),gift=newGame()
 unlink(gift,gift.links[0].id);assert.equal(gift.bio,45)
 assert.equal(plant(s,'vent',{x:0,z:0}),undefined)
 let a=plant(s,'relay',{x:-1,z:0}),b=plant(s,'relay',{x:1,z:0})
 connect(s,a,b,'water');a.inv.water=2
 let p=blueprint(s,[a.id,b.id],'Twin'),before=JSON.stringify(s)
 assert.throws(()=>stamp(s,p,-1,0));assert.equal(JSON.stringify(s),before)
 let clone=stamp(s,p,-1,4);assert.equal(clone.bio,s.bio-5);assert.equal(clone.nodes.at(-2).inv.water,0)
 remove(s,a);assert.equal(s.bio,43);assert.ok(undo(s));assert.equal(s.bio,40);assert.equal(s.stash.length,0);assert.equal(undo(s),false)
})
test('adaptive rules respect delay, hysteresis, forecast and manual override',()=>{
 let s=newGame(1,6),v=add(s,'valve',0,0),reg=add(s,'adaptive',2,0)
 const rule={sensor:1,valve:v.id,above:false,key:'water',threshold:8,rate:.5,event:'dry'}
 assert.equal(program(s,reg,{...rule,valve:1}),false)
 assert.ok(program(s,reg,rule));automate(s,{});assert.equal(v.effective,.5)
 s.nodes[0].inv.water=15;s.time=2;automate(s,{});assert.equal(v.effective,.5)
 s.time=3;s.nodes[0].inv.water=10;automate(s,{});assert.equal(v.effective,.5)
 s.nodes[0].inv.water=15;automate(s,{});assert.equal(v.effective,2)
 s.time=6;automate(s,{next:'dry'});assert.equal(v.effective,.5)
 v.manual=true;v.limit=0;automate(s,{id:'dry'});assert.equal(v.effective,0)
})
test('slot import rejects bad IDs, hostile text, corrupt material or invalid checkpoints',()=>{
 let c=campaign();assert.equal(parseSave(packet(c)).book.stage,1)
 assert.throws(()=>parseSave(packet(c,'{}')))
 c.zones[0].nodes[0].inv.water=-2;assert.throws(()=>parseSave(packet(c)))
 c=campaign();c.zones[0].links[0].from=999;assert.throws(()=>parseSave(packet(c)))
 c=campaign();c.reports=['<img>'];assert.throws(()=>parseSave(packet(c)))
 const store=new Map(),files=saves({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)})
 for(let i of [1,2,3])files.write(i,JSON.parse(packet(campaign())),null)
 assert.throws(()=>files.write(4,{},null));assert.throws(()=>files.write(2,{},null))
 assert.equal(files.current(),3)
})
test('manual starting links unlock forest and pay once',()=>{
 let c=campaign(),s=c.zones[0],d=s.nodes[1]
 for(let [a,b] of [[s.nodes[0],d],...s.nodes.filter(n=>n.kind==='uptake').slice(0,2).map(n=>[d,n]),[d,s.nodes.find(n=>n.kind==='overflow')]])assert.ok(connect(s,a,b).id)
 for(let i=0;i<500;i++)step(c)
 assert.equal(c.stage,2);assert.ok(s.sugar>=25)
 assert.ok(buy(c,0));assert.equal(buy(c,0),false)
})
test('ten simulated minutes at 150 organs and 250 typed links across four districts',()=>{
 let c=campaign()
 c.stage=6;c.zones=Array.from({length:4},(_,i)=>{
  let z=structuredClone(c.zones[0])
  Object.assign(z,{index:i,stage:6,nodes:[],links:[],next:1})
  for(let j=0;j<(i<2?13:12);j++){
   let a=add(z,'collector',-4,j),d=add(z,'digester',0,j),m=add(z,'mixer',4,j)
   for(let k of ['food','water'])assert.ok(connect(z,a,d,k,false,true).id)
   for(let k of ['sugar','amino','fibre'])assert.ok(connect(z,d,m,k,false,true).id)
  }
  return z
 })
 for(let i=0;i<2400;i++){
  step(c)
  if(i%300===299){bounds(c);c=parseSave(packet(c)).book}
 }
 assert.equal(c.clock,2400)
})

import {accept} from '../src/requests.ts'
import {diagnose,throughput} from '../src/director.ts'
test('requests expire, retry, resume from disk and pay once',()=>{
 let c=campaign()
 assert.equal(accept(c,2),false)
 assert.ok(accept(c,0))
 assert.equal(accept(c,1),false)
 for(let i=0;i<240;i++)step(c)
 assert.equal(c.receipt.ok,false)
 c=campaign()
 c.zones[0]=layout(c.zones[0],0).s
 assert.ok(accept(c,0))
 for(let i=0;i<32;i++)step(c)
 c=parseSave(packet(c)).book
 assert.ok(c.job.work>0)
 for(let i=0;i<208;i++)step(c)
 assert.deepEqual(c.medals,[0])
 assert.equal(c.receipt.ok,true)
 assert.equal(accept(c,0),false)
})
test('scope records bounded telemetry, identifies pauses and rejects corrupt imports',()=>{
 let c=campaign()
 let z=c.zones[0]=layout(c.zones[0],0).s
 for(let i=0;i<400;i++)step(c)
 assert.equal(z.trace.length,90)
 assert.ok(z.links.some(l=>l.history.length===10&&throughput(l)>0))
 let n=z.nodes[1];n.paused=true
 assert.match(diagnose(z,n).cause,/Resume/)
 parseSave(packet(c))
 z.trace.push(null);assert.throws(()=>parseSave(packet(c)))
 delete z.trace;for(let l of z.links)delete l.history
 parseSave(packet(c))
 c.job={id:20};assert.throws(()=>parseSave(packet(c)))
})

import {requests,fulfil} from '../src/requests.ts'
test('all ten payouts respect location, health, the dinner clock and unchanged lines',()=>{
 const c=campaign()
 c.stage=6
 c.zones=[0,1,2,3].map(i=>({...campaign(newGame(i,6)).zones[0],visited:true,recovery:90}))
 let messages=[]
 for(const [id,[,,kind,,i,goal]] of requests.entries()){
  assert.ok(accept(c,id))
  const z=c.zones[i]
  if(z){
   const m=add(z,kind,1,1)
   m.rate=1
   z.bloom=z.pressure=50
   if(['repair','vent'].includes(kind)){
    fulfil(c,()=>{});assert.equal(c.job.work,0)
   }
   z.bloom=z.pressure=10
  }else{
   c.zones[2].links.push({id:120})
   fulfil(c,()=>{});assert.equal(c.receipt.ok,false)
   assert.ok(accept(c,id))
   c.zones[1].recovery=79;fulfil(c,()=>{})
   assert.equal(c.job.work,0);c.zones[1].recovery=90
  }
  let left=c.job.left
  c.trial=10;fulfil(c,()=>{});assert.equal(c.job.left,left);c.trial=null
  for(let j=0;j<goal*4;j++)fulfil(c,k=>messages.push(k))
  assert.equal(c.job,null);assert.equal(c.receipt.ok,true)
  assert.equal(accept(c,id),false)
 }
 assert.equal(c.points,10);assert.equal(c.zones[0].bio,45+180)
 assert.deepEqual(messages,Array(10).fill('paid'))
})

import {active,trigger,motionOf,meter} from '../src/reflex.ts'
test('three distinct buds bank one reflex, no stacking, saves retain it, pressure limits spending',()=>{
 let c=campaign(),z=c.zones[0]
 assert.equal(trigger(c,'rush'),false)
 assert.ok(harvest(z,0));assert.equal(harvest(z,0),false)
 for(let j of [1,2,3])harvest(z,j)
 assert.equal(z.bio,69);assert.equal(z.chargeBuds,3)
 z.pressure=91;assert.equal(trigger(c,'rush'),false)
 z.pressure=75;assert.ok(trigger(c,'rush'));assert.equal(z.pressure,85)
 for(let j of [4,5,6])harvest(z,j)
 for(let i=0;i<30;i++)step(c)
 c=parseSave(packet(c)).book;z=c.zones[0]
 assert.equal(meter(z),'Rush · 8s')
 assert.equal(trigger(c,'mend'),false)
 for(let i=0;i<30;i++)step(c)
 assert.equal(active(z),false)
 z.pressure=7;z.nodes[1].integrity=12
 assert.ok(trigger(c,'mend'));assert.equal(z.pressure,0);assert.equal(z.nodes[1].integrity,37)
 z.chargeBuds=4;assert.throws(()=>parseSave(packet(c)))
})
test('Rush accelerates a supplied digester for exactly sixty ticks and preserves material bounds',()=>{
 let c=campaign(),s=c.zones[0]=layout(c.zones[0],0).s
 let d=s.nodes.find(n=>n.kind==='digester')
 for(let i=0;i<16;i++)step(c)
 for(let i=0;i<3;i++)harvest(s,i)
 s.nodes[0].inv.food=20;s.nodes[0].food=[9,4,2,5]
 assert.ok(trigger(c,'rush'))
 for(let j=0;j<60;j++){
  step(c);assert.ok(Math.abs(d.rate-1.8)<1e-6,'rate '+d.rate+' tick '+j);bounds(c)
 }
 step(c);assert.equal(d.rate,1.2)
})
test('Mend improves lining, suppresses patches, and counts once during dinner',()=>{
 const c=campaign(),z=c.zones[0],other=structuredClone(c)
 z.chargeBuds=3;c.trial=other.trial=0
 assert.ok(trigger(c,'mend'));assert.equal(c.interventions,1)
 c.trial=other.trial=null
 for(let i=0;i<60;i++){step(c);step(other)}
 assert.ok(z.lining>other.zones[0].lining+9)
 assert.ok(z.bloom<other.zones[0].bloom)
})
test('flow moves smoothly between commits without overshoot or changing the simulation',()=>{
 const l={count:0};motionOf(l,0,0)
 let prior=0
 for(let i=1;i<60;i++){
  const m=motionOf(l,i/60,1)
  assert.ok(m.value>prior&&m.value<1);prior=m.value
 }
 assert.ok(prior>.999);assert.deepEqual(l,{count:0})
 assert.equal(motionOf(l,3,10).value,10)
})
