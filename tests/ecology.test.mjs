import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,step,weather} from '../src/campaign.ts'
import {ecosystem,sites,discover,research,graft,breed,cultivate,route,freight,lifecycle,launch,upgradeLine,conditions} from '../src/ecology.ts'
import {parseSave} from '../src/saves.ts'
import {add,connect,unlink,cap} from '../src/sim.ts'
import {metabolism,transfer} from '../src/metabolism.ts'
import {biomeUI} from '../src/biomeUI.ts'
const packet=book=>JSON.stringify({book,player:{x:0,y:1.79,z:6,yaw:0,pitch:0},quality:1,zoom:1})
function world(stage){
 const c=campaign()
 c.stage=stage;c.zones=Array.from({length:Math.min(stage,4)},(_,index)=>{
  const z=campaign().zones[0]
  return {...z,index,stage,visited:true}
 })
 ecosystem(c)
 return c
}
test('legacy saves gain fieldwork on first tick, survey is local and never pays twice',()=>{
 let c=parseSave(packet(campaign())).book
 step(c)
 const a=sites[0]
 assert.equal(discover(c,{x:0,z:0},0),false)
 assert.equal(discover(c,sites[3],3),false)
 assert.ok(discover(c,a,0))
 assert.ok(research(c,2))
 assert.ok(graft(c,c.zones[0].nodes[2],0))
 c=parseSave(packet(c)).book
 assert.equal(discover(c,a,0),false)
 assert.equal(c.eco.insight,1)
 assert.deepEqual(c.zones[0].nodes[2].traits,[0])
 c.eco.genes=[99]
 assert.throws(()=>parseSave(packet(c)))
})
test('banked traits, crosses and rare mutation require live, fed parents',()=>{
 const c=world(4),z=c.zones[0],a=z.nodes[2],b=add(z,'fibre',4,3)
 c.eco.insight=10;c.eco.genes=[0,1]
 for(let i=0;i<4;i++)assert.ok(research(c,2))
 assert.equal(research(c,2),false)
 assert.ok(graft(c,a,0)&&graft(c,b,1))
 assert.equal(breed(c,a,b),false)
 for(const n of [a,b])Object.assign(n,{feed:1,vitality:80,pop:80})
 assert.ok(breed(c,a,b))
 assert.deepEqual(a.traits,[1,0])
 for(let i=0;i<240;i++)cultivate(c,z,weather(c),()=>{})
 assert.ok(c.eco.genes.includes(8))
 assert.equal(c.eco.insight,0)
})
test('waste to enzyme respects capacity and cannot leave dangling gene-specific links',()=>{
 const c=world(3),z=c.zones[0],n=z.nodes[2],src=add(z,'protein',2,1),dst=z.nodes[1]
 c.eco.genes=[6,0];assert.ok(graft(c,n,6))
 const a=connect(z,src,n,'waste'),b=connect(z,n,dst,'enzyme')
 assert.ok(a.id&&b.id)
 n.inv.waste=1;n.inv.enzyme=11.99;n.feed=1
 cultivate(c,z,weather(c),()=>{})
 assert.equal(n.inv.enzyme,12);assert.ok(Math.abs(n.inv.waste-.98)<1e-6)
 cultivate(c,z,weather(c),()=>{})
 assert.ok(Math.abs(n.inv.waste-.98)<1e-6)
 assert.equal(graft(c,n,0),false)
 assert.ok(parseSave(packet(c)))
 unlink(z,a.id);unlink(z,b.id)
 assert.ok(graft(c,n,0))
})
test('freight obeys priorities, reserves, food composition and capacity across reload',()=>{
 let c=world(3)
 const [a,b,d]=c.zones.map(z=>add(z,'vacuole',2,2,'food'))
 a.inv.food=5;a.food=[2,1,1,1];a.reserve=4.5
 assert.ok(route(c,0,a.id,1,b.id)&&route(c,0,a.id,2,d.id))
 assert.equal(route(c,0,a.id,1,b.id),false)
 c.eco.routes[1].priority=2
 freight(c);assert.equal(b.inv.food,0);assert.equal(d.inv.food,.25)
 d.inv.food=cap('food',d);d.food=[10,10,10,10]
 freight(c);freight(c)
 assert.equal(a.inv.food,4.5);assert.equal(b.inv.food,.25)
 c=parseSave(packet(c)).book
 assert.equal(c.eco.routes[1].count,.25)
 c.zones[1].nodes.pop();freight(c);assert.equal(c.eco.routes.length,1)
})
test('raised line avoids peristalsis and the lift tier increases capacity',()=>{
 const c=world(3),z=c.zones[0],a=add(z,'collector',-1,4),b=add(z,'vacuole',1,4),l=connect(z,a,b,'water')
 a.inv.water=10
 transfer(z,{id:'pulse'});assert.equal(l.rate,1)
 assert.ok(upgradeLine(z,l));assert.equal(upgradeLine(z,l),false)
 transfer(z,{id:'pulse'});assert.equal(l.rate,2)
 z.research=[1,0,0,0];transfer(z,{id:'pulse'});assert.equal(l.rate,3)
})
test('host recovery feeds back into growth and routines affect actual supplies',()=>{
 const c=world(3),e=c.eco
 e.health=30;e.age=90;const bad=weather(c)
 e.health=90;e.age=450;const good=weather(c)
 assert.ok(bad.growth>good.growth&&bad.water<good.water)
 c.trial=0
 const w={water:1};assert.equal(conditions(c,w),w)
})
test('competing wild strain migrates then declines in a diverse district',()=>{
 const c=world(2),z=c.zones[0]
 const n=add(z,'colony',0,5)
 for(const a of [n,z.nodes[2]])Object.assign(a,{pop:90,feed:1,vitality:90})
 z.wild={kind:'colony',size:70,cool:0}
 cultivate(c,z,weather(c),()=>{})
 assert.equal(c.zones[1].wild.size,20)
 Object.assign(add(z,'protein',4,4),{feed:1,pop:80})
 const before=z.wild.size
 cultivate(c,z,weather(c),()=>{})
 assert.ok(z.wild.size<before)
})
test('mastery survives saving, rewards sustained stability, and preserves the campaign on failure',()=>{
 let c=world(6)
 assert.equal(launch(c),false)
 c.result='win'
 assert.ok(launch(c));assert.equal(launch(c),false)
 for(const z of c.zones){z.recovery=90;z.bloom=1}
 const phases=new Set()
 for(let i=0;i<960;i++){
  phases.add(c.eco.run.hazard)
  lifecycle(c,()=>{},true)
  if(i===450)c=parseSave(packet(c)).book
 }
 assert.equal(phases.size,4);assert.equal(c.eco.level,1);assert.equal(c.eco.insight,4)
 assert.ok(launch(c))
 for(let i=0;i<960;i++)lifecycle(c,()=>{},false)
 assert.equal(c.eco.level,1);assert.equal(c.eco.records[0].win,false);assert.equal(c.result,'win')
})
test('grafted water and biomass tradeoffs apply to production',()=>{
 function trial(traits){
  const c=campaign(),z=c.zones[0],n=z.nodes[2]
  z.links=[];Object.assign(n,{traits,vitality:90,pop:90});n.inv.water=2
  metabolism(z,weather(c))
  return [n.inv.water,z.bio]
 }
 const dry=trial([1]),fast=trial([0])
 assert.ok(dry[0]>fast[0]&&dry[1]<fast[1])
})
test('all six living biome panels render and connect to the simulation',()=>{
 const c=campaign()
 let body=''
 const ui=biomeUI({campaign:()=>c,icons:()=>({}),player:()=>sites[0],dialog:(_,b)=>body=b,save(){},tone(){},say(){}})
 for(const name of ['host','survey','science','lab','mastery','cargo']){
  assert.ok(ui(name,0));assert.ok(body.includes('Back to biome'));assert.doesNotMatch(body,/undefined|NaN/)
 }
 ui('collect',0);ui('fund',2);ui('graft',0)
 assert.deepEqual(c.zones[0].nodes[2].traits,[0])
})

import {nourish,gateEntry,contract} from '../src/ecology.ts'
test('survey springs have a bounded local supply and gate arrivals avoid built machinery',()=>{
 const c=world(2),z=c.zones[0],a=sites[1]
 const near=add(z,'colony',a.x-1,a.z),far=add(z,'colony',a.x-3,a.z)
 assert.ok(discover(c,a,1))
 nourish(c.eco,z)
 assert.equal(near.inv.water,.03);assert.equal(far.inv.water,0)
 near.inv.water=11.999;nourish(c.eco,z);assert.equal(near.inv.water,12)
 near.paused=true;nourish(c.eco,z);assert.equal(far.inv.water,.03)
 const block=add(z,'digester',-9.85,0)
 const p=gateEntry(z,1,0)
 assert.ok(p.x<0&&p.x>-10.42&&Math.hypot(p.x-block.x,p.z)>2)
 assert.ok(gateEntry(z,-1,0).x>0)
})
test('all mastery objectives demand work even in a stable factory',()=>{
 for(let i=1;i<8;i++){
  const c=world(6),z=c.zones[0],e=c.eco
  c.result='win';e.level=i
  for(const q of c.zones){q.recovery=92;q.bloom=0;q.lining=70}
  const objective=contract(e)
  assert.ok(launch(c))
  for(let j=0;j<960;j++)lifecycle(c,()=>{},true)
  assert.equal(e.level,i,objective.name)
  assert.ok(launch(c))
  const a=z.nodes[2],b=add(z,'protein',3,4)
  a.feed=b.feed=1;a.traits=[0,1]
  z.refined=.02;z.links[0].raised=true;z.links[0].rate=1
  e.routes.push({rate:1})
  for(const q of c.zones)q.lining=90
  for(let j=0;j<960;j++)lifecycle(c,()=>{},true)
  assert.equal(e.level,i+1,objective.name)
 }
})
