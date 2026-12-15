import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,step} from '../src/campaign.ts'
import {connect,harvest,plant,unlink} from '../src/sim.ts'
import {startShift,lesson,traceOutputs,coaching} from '../src/shift.ts'
import {parseSave} from '../src/saves.ts'

const restored=book=>parseSave(JSON.stringify({book,player:{x:0,z:6,yaw:0,pitch:0},quality:1,zoom:1})).book
test('earlier saves stay outside the tutorial and invalid movement is rejected',()=>{
 const c=campaign()
 assert.equal(lesson(restored(c)),null)
 startShift(c)
 assert.equal(lesson(restored(c)).step,1)
 c.shift.turn='fast'
 assert.throws(()=>restored(c))
})
test('first shift guides a working Cradle, with real costs and no grant of resources',()=>{
 let c=campaign()
 startShift(c)
 const wire=step=>{
  const {step:index,key,a,b}=lesson(c)
  assert.equal(index,step)
  const line=connect(c.zones[0],a,b,key)
  assert.ok(line.id)
  return line
 }
 assert.ok(harvest(c.zones[0],0))
 wire(2)
 assert.equal(lesson(c).step,3)
 c.shift.walk=1
 assert.equal(lesson(c).step,4)
 c.shift.turn=.24
 assert.equal(lesson(c).step,5)
 const rows=traceOutputs(c.zones[0],lesson(c).a)
 assert.equal(rows[0].destination.kind,'colony')
 assert.equal(rows.filter(r=>!r.destination).length,3)
 c.shift.checked=true
 c=restored(c)
 wire(6)
 assert.equal(lesson(c).step,7)
 const z=c.zones[0],before=z.bio
 assert.ok(plant(z,'vacuole',{x:2,z:4},null,'lipid'))
 assert.equal(z.bio,before-6)
 wire(8);wire(9)
 const fibre=wire(10)
 assert.equal(lesson(c).step,11)
 unlink(z,fibre.id)
 assert.equal(lesson(c).step,10)
 wire(10)
 for(let tick=0;tick<1200&&c.stage===1;tick++)step(c)
 assert.equal(c.stage,2)
 assert.ok(traceOutputs(z,z.nodes[1]).every(r=>r.moved))
 assert.equal(lesson(restored(c)).step,11)
})
test('remapped controls, touch instructions and a direct lipid outlet work',()=>{
 const c=campaign(),z=c.zones[0]
 startShift(c)
 harvest(z,0)
 assert.match(coaching(lesson(c),{keys:()=> 'Z',label:n=>n.kind})[1],/Press Z/)
 assert.match(coaching(lesson(c),{mobile:true,label:n=>n.kind})[1],/Tap Link/)
 Object.assign(c.shift,{walk:1,turn:.24,checked:true})
 for(const [key,a,b] of [['food',0,1],['amino',1,4],['lipid',1,5]])assert.ok(connect(z,z.nodes[a],z.nodes[b],key).id)
 assert.equal(lesson(c).step,10)
})

test('controller and touch coaching follow the active device and selected endpoint',()=>{
 const a='Collector',b='Digester',wire={step:2,a,b,key:'food'}
 const pad={pad:true,label:x=>x}
 assert.match(coaching({step:1},pad)[1],/right stick.*A/i)
 assert.match(coaching(wire,pad)[1],/X for Link.*A on Collector, then Digester/)
 assert.equal(coaching(wire,{...pad,src:a})[1],'Aim at Digester and press A.')
 assert.match(coaching({step:5},pad)[1],/View.*D-pad/)
 assert.deepEqual(coaching(wire,{mobile:true,label:x=>x}).slice(1),['Tap Link. Collector → Digester.','Link by list'])
})
