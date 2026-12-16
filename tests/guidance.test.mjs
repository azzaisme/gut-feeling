import {urgent} from '../src/director.ts'
import {parseSave} from '../src/saves.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {newGame,connect,harvest,plant,dt} from '../src/sim.ts'
import {campaign,task,step,openWorld,travel} from '../src/campaign.ts'
import {layout} from '../src/plans.ts'
import {needsForestWater,unfinished,guildReport} from '../src/guidance.ts'

for(const [district,plan,key] of [[1,1,'water'],[2,2,'gas'],[3,4,'fibre']]){
 test('assisted plan preserves '+key+' priority and exact cost through reload',()=>{
  const z=newGame(district,5)
  z.bio=300
  const full=layout(z,plan),partial=layout(z,plan,null,true)
  assert.equal(needsForestWater(z),false)
  const s=JSON.parse(JSON.stringify(partial.s))
  const wire=unfinished(s)
  assert.equal(wire.key,key)
  assert.equal(needsForestWater(s),district===1)
  assert.equal(partial.price+wire.price,full.price)
  const line=connect(s,wire.a,wire.b,key)
  assert.ok(line.id)
  if(key==='fibre'){
   const outputs=s.links.filter(l=>l.from===wire.a.id)
   assert.equal(outputs[wire.a.ratio===1?0:1].to,wire.b.id)
  }
  assert.equal(s.bio,full.s.bio)
  assert.equal(unfinished(s),undefined)
  assert.equal(needsForestWater(s),false)
 })
}
test('guild reset explains the broken supply and survives recovery',()=>{
 const c=campaign()
 c.stage=c.zones[0].stage=2;openWorld(c)
 const z=c.zones[1]
 z.visited=true;z.bio=300
 c.zones[1]=layout(z,1).s
 c.hold=31;c.miss=1
 const events=[]
 step(c,()=>{},s=>events.push(s))
 assert.equal(c.hold,0)
 assert.equal(c.guildReset.seconds,31)
 assert.match(c.guildReset.reason,/Generalist · Needs water/i)
 assert.ok(events.includes('guildReset'))
 const restore=()=>parseSave(JSON.stringify({book:c,player:{x:0,z:6,yaw:0,pitch:0},quality:1,zoom:1})).book
 assert.deepEqual(restore().guildReset,c.guildReset)
 const n=c.zones[1].nodes.find(n=>n.kind==='protein')
 Object.assign(n,{ready:0,feed:.2,note:'Needs amino'})
 assert.ok(urgent(c.zones[1]).includes(n))
 const row=guildReport(c).find(r=>r.n===n)
 assert.match(row.flow,/amino/)
 assert.match(row.advice,/100%/)
 assert.equal(task(c)[2],'guilds')
 c.stage=3;c.zones[2].visited=true;c.hold=131
 assert.match(task(c)[0],/90\/90s/)
})

test('tutorial tank and sugar split sustain two guilds through the Basin unlock',()=>{
 const c=campaign(),z=c.zones[0]
 const [a,d]=z.nodes
 const [one,two]=z.nodes.filter(n=>n.kind==='uptake')
 assert.ok(harvest(z,0))
 assert.ok(connect(z,a,d,'food').id)
 assert.ok(connect(z,d,one,'amino').id)
 const tank=plant(z,'vacuole',{x:0,z:3},null,'lipid')
 assert.ok(tank)
 assert.ok(connect(z,d,tank,'lipid').id)
 assert.ok(connect(z,tank,two,'lipid').id)
 assert.ok(connect(z,d,z.nodes.find(n=>n.kind==='overflow'),'fibre').id)
 const {s}=layout(z,0)
 assert.equal(s.links.length,11)
 assert.ok(s.links.some(l=>l.to===tank.id&&l.from===d.id))
 assert.ok(s.links.some(l=>l.from===tank.id&&l.to===two.id))
 assert.equal(layout(s,0).price,0)
 c.zones[0]=s
 while(c.stage===1&&c.clock<120/dt)step(c)
 assert.equal(c.stage,2)
 const forest=layout(travel(c,1),1,null,true)
 c.zones[1]=forest.s
 const {wire}=forest
 assert.ok(connect(forest.s,wire.a,wire.b,wire.key).id)
 while(c.stage===2&&c.clock<360/dt)step(c)
 assert.equal(c.stage,3)
 assert.match(task(c)[0],/Basin/)
})
