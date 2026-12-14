import {relay,finishLegacy} from '../src/legacy.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,travel,step,openWorld} from '../src/campaign.ts'
import {accessible,delve,objective,walkPassage,attune,project,total,complete,nursery,deliver,cell} from '../src/frontier.ts'
import {pathTo,grotto} from '../src/hollow.ts'
import {parseSave} from '../src/saves.ts'
import {add,harvest} from '../src/sim.ts'
const roundtrip=book=>parseSave(JSON.stringify({book,player:{x:0,z:6,yaw:0,pitch:0},quality:1,zoom:1})).book
test('frontiers branch from the core without granting early access to locked regions',()=>{
 const c=campaign(),z=travel(c,4)
 assert.equal(z.index,4)
 for(let i of [1,2,3,6,7,8,9,10,11,12]){
  assert.equal(accessible(c,i),false)
  assert.equal(travel(c,i),z)
 }
 const m=delve(z),r=z.voyage.route
 walkPassage(m,r,-100,0);assert.equal(m.at(r.x,r.z),m.start)
 assert.deepEqual(roundtrip(c).zones[4].voyage.route,r)
 r.x=0;assert.throws(()=>roundtrip(c))
})
test('all 40 expeditions can be walked including every hidden cache and restored once',()=>{
 const c=campaign();c.stage=c.zones[0].stage=6;openWorld(c)
 let meters=0,work=0
 for(let i=0;i<8;i++){
  const z=travel(c,4+i)
  assert.equal(z.index,i+4)
  assert.ok(nursery(z).cost>0)
  for(let l=0;l<5;l++){
   const m=delve(z),r=z.voyage.route,p=project(i,l)
   if(l===4)grotto(m).dispose()
   assert.equal(attune(c,m),'empty')
   function go(to){
    const path=pathTo(m,m.at(r.x,r.z),to)
    assert.ok(path.length>1)
    for(const a of path.slice(1)){
     const q=m.point(a);walkPassage(m,r,q.x-r.x,q.z-r.z);meters+=cell
     assert.equal(m.at(r.x,r.z),a)
    }
    return attune(c,m)
   }
   assert.equal(go(m.cache),'cache');assert.equal(attune(c,m),'empty')
   for(let n of m.seals){assert.equal(objective(m,r),n);assert.equal(go(n),'seal')}
   assert.equal(go(m.relic),'relic');assert.equal(complete(c),false)
   p.keys.forEach((k,b)=>{
    const tank=add(z,'vault',0,0,k)
    tank.reserve=1;tank.inv[k]=p.goals[b]+1
    assert.equal(deliver(z,b),p.goals[b]);assert.equal(tank.inv[k],1);assert.equal(deliver(z,b),0)
   })
   assert.equal(complete(c),false);z.voyage.work=p.work;work+=p.work
   assert.ok(complete(c));assert.ok(!complete(c))
  }
  assert.equal(z.voyage.secrets.length,5)
 }
 assert.equal(total(roundtrip(c)),40)
 c.result='win'
 for(let i=0;i<8;i++){
  const z=c.zones[4+i],key=project(i,0).keys[0]
  const tank=add(z,'vault',0,0,key)
  tank.inv[key]=8
  assert.ok(relay(c,i,true).ready)
 }
 for(const id of [0,1]){
  const copy=roundtrip(c)
  assert.ok(finishLegacy(copy,id))
  assert.equal(roundtrip(copy).finale,id)
  assert.equal(finishLegacy(copy,1-id),false)
 }
 console.log('Distance including cache detours in metres',Math.round(meters),'working seconds',work)
})
test('fresh chapter one factories supply their own projects without injected inventory',()=>{
 for(let i of [4,5]){
  const c=campaign(),z=travel(c,i)
  for(let j=0;j<10&&z.bio<nursery(z).cost;j++)harvest(z,j)
  const kit=nursery(z)
  assert.ok(kit.cost<=z.bio)
  c.zones[i]=kit.s
  const v=kit.s.voyage,p=project(i-4,0)
  for(let t=0;t<3600;t++){
   step(c)
   if(t%40===39){deliver(kit.s,0);deliver(kit.s,1)}
   if(v.work>=p.work&&v.paid.every((x,j)=>x>=p.goals[j]-1e-6))break
  }
  console.log('Factory',i,'seconds',c.clock/4,'paid',v.paid,'working',v.work)
  assert.deepEqual(v.paid,p.goals);assert.equal(v.work,p.work);roundtrip(c)
 }
})
