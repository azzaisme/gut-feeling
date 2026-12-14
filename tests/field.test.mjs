import test from 'node:test'
import assert from 'node:assert/strict'
import {add,connect,newGame} from '../src/sim.ts'
import {scan,ports} from '../src/field.ts'
import {stance,stride} from '../src/stride.ts'

function setup(hz=60){
 const m=stance(),p={x:0,y:1.79,z:0,yaw:0,vy:0},events=[]
 const advance=(seconds,x=0,z=0,sprint=false,focus=false,still=false)=>{
  for(let i=0;i<Math.round(hz*seconds);i++)stride(m,p,1/hz,x,z,sprint,focus,still,
   (dx,dz)=>{p.x+=dx;p.z+=dz},kind=>events.push(kind))
 }
 return {m,p,advance,events}
}
test('walking distance and footfalls agree at 30, 60 and 144 Hz, including diagonal motion',()=>{
 const results=[30,60,144].map(hz=>{
  const {p,advance,events}=setup(hz)
  advance(2,1,1);advance(.5)
  assert.ok(Math.abs(p.x+p.z)<1e-6)
  assert.ok(Math.abs(Math.hypot(p.x,p.z)-10)<.07)
  return events.length
 })
 assert.deepEqual(results,[7,7,7])
})
test('jump rejects a second impulse but remembers a press just before landing',()=>{
 const {m,p,advance,events}=setup()
 m.queue=.14;advance(.016);m.queue=.14;advance(.6)
 assert.equal(events.length,1)
 m.queue=.14;advance(.18);assert.ok(p.y>1.79)
 advance(1);assert.deepEqual(events,['jump','land','jump','land'])
 assert.equal(p.y,1.79);assert.ok(Math.abs(m.dip)<.003)
})
test('focus slows sprint, then reduced motion removes camera offsets',()=>{
 const {m,p,advance}=setup()
 advance(1,1,0,true);assert.ok(m.run>.99)
 const a=p.x
 advance(1,1,0,true,true);assert.ok(p.x-a<3&&m.zoom>.99)
 advance(2,1,0,true,false,true)
 for(const k of ['dip','run','roll','zoom','sway','bob'])assert.ok(Math.abs(m[k])<.00001)
})
test('dual input preview and actual connections agree even when picked backwards',()=>{
 const z=newGame(),a=add(z,'collector',2,0),b=add(z,'digester',5,0)
 assert.deepEqual(ports(z,b,a),['food','water'])
 const l=connect(z,b,a,'water')
 assert.equal(l.from,a.id);assert.equal(l.to,b.id)
 assert.deepEqual(ports(z,b,a),['food','water'])
 assert.equal(connect(z,a,b,'food').key,'food')
 assert.equal(connect(z,a,b,'water').same.id,l.id)
})
test('field scan identifies a missing line, then traces the upstream fault',()=>{
 const z=newGame(),a=add(z,'collector',2,0),b=add(z,'digester',5,0)
 const read=()=>scan(z,b,n=>n.kind)
 assert.match(read(),/Connect a food input/)
 connect(z,a,b,'food')
 assert.match(read(),/collector/);assert.match(read(),/Intake limited/)
 b.integrity=12;assert.match(read(),/Repair the damaged tissue/)
 b.inv.food=5;assert.match(read(),/5.0 \/ 12/)
})
