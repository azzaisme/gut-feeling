import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,step,weather} from '../src/campaign.ts'
import {crew,hostLoad,tissueLoad,incidents} from '../src/physiology.ts'
import {critical} from '../src/triage.ts'
import {parseSave} from '../src/saves.ts'

test('damage is reversible with actual drainage, hydration and SCFA',()=>{
 for(const id of ['toxin','spice','alcohol','run']){
  const simulate=protect=>{
   const z={lining:75,metrics:{W:protect?1:0,scfa:protect?.25:0}}
   for(let i=0;i<240;i++)tissueLoad(z,hostLoad(id,60-i/4),protect?.075:0)
   return z
  }
  const exposed=simulate(false),safe=simulate(true)
  assert.ok(exposed.lining<75,id)
  assert.equal(safe.lining,75,id)
  assert.ok(critical(exposed));assert.equal(critical(safe),null)
 }
})
test('the repair colony prioritises the weakest machine without draining reserves',()=>{
 const z={time:5,bio:11,cleaners:true,nodes:[{integrity:45},{integrity:10}]}
 crew(z);assert.equal(z.nodes[1].integrity,25);assert.equal(z.bio,10)
 z.time=10;crew(z);assert.equal(z.nodes[1].integrity,25)
 z.bio=30;z.cleaners=false;crew(z);assert.equal(z.bio,30)
})
test('incident transitions emit one warning and preserve old v7 slots',()=>{
 for(const id of Object.keys(incidents)){
  const book=campaign(),z=book.zones[0],alerts=[]
  const read=()=>parseSave(JSON.stringify({book,player:{x:0,z:6.66,yaw:0,pitch:0},quality:1,zoom:1}))
  read()
  book.event={id,mode:'forecast',left:0}
  z.cleaners=true
  for(let i=0;i<6;i++)step(book,(k,name)=>{if(k==='incident')alerts.push(name)})
  assert.deepEqual(alerts,[id]);assert.equal(read().book.zones[0].cleaners,true)
  z.toxins=101;assert.throws(read)
 }
})
test('sugar rush changes mix, then crashes without leaking into dinner',()=>{
 const c=campaign()
 c.event={id:'sweets',mode:'active',left:26}
 const peak=weather(c)
 c.event.left=25;assert.equal(peak.food,weather(c).food*8)
 assert.equal(peak.mix[0],.74)
 c.trial=12;assert.equal(weather(c).id,'dinner');assert.equal(weather(c).acid,0)
})

import {audible} from '../src/soundscape.ts'
test('sources follow listener yaw, respect occlusion, and fall silent on pause',()=>{
 const p={x:0,z:0,yaw:0},motor={kind:'collector',x:5,z:0,rate:1,ready:0,integrity:100}
 const z={nodes:[motor],time:1}
 const [right]=audible(z,p);assert.equal(right.pan,1)
 p.yaw=Math.PI;assert.equal(audible(z,p)[0].pan,-1)
 z.nodes.push({...motor,x:3,paused:true})
 const [behind]=audible(z,p)
 assert.equal(behind.muffled,true);assert.ok(behind.level<right.level)
 motor.paused=true;assert.equal(audible(z,p).length,0)
})

import {relay,legacy,finishLegacy} from '../src/legacy.ts'
import {add,newGame} from '../src/sim.ts'
import {project} from '../src/frontier.ts'
test('relay orders are atomic, respect reserves, and unlock one persistent finale',()=>{
 const c=campaign()
 c.result='win'
 for(let i=0;i<8;i++){
  const z=c.zones[i+4]=newGame(i+4,6)
  z.voyage={level:5}
  const key=project(i,0).keys[0],tank=add(z,'vault',0,0,key)
  tank.reserve=5;tank.inv[key]=12
  assert.equal(relay(c,i,true).ready,false);assert.equal(tank.inv[key],12)
  assert.equal(finishLegacy(c,0),false)
  tank.inv[key]++
  assert.ok(relay(c,i,true).ready);assert.equal(tank.inv[key],5)
  assert.equal(relay(c,i,true).ready,false)
 }
 assert.ok(legacy(c).ready)
 assert.ok(finishLegacy(c,1))
 assert.equal(finishLegacy(c,0),false);assert.equal(c.finale,1)
})

test('background crews share the current wallet and never spend the last ten',()=>{
 const wallet={bio:11},district={time:5,bio:500,cleaners:true,nodes:[{integrity:0}]}
 crew(district,wallet);crew(district,wallet)
 assert.equal(wallet.bio,10);assert.equal(district.bio,500)
 assert.equal(district.nodes[0].integrity,15)
})
