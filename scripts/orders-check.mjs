// Isolate deadline feasibility from routing. Supply one machine before every
// tick and empty its outputs. This measures headroom, not a campaign time.
import assert from 'node:assert/strict'
import {campaign,weather} from '../src/campaign.ts'
import {add,defs,empty,newGame,dt} from '../src/sim.ts'
import {metabolism} from '../src/metabolism.ts'
import {requests,accept,fulfil} from '../src/requests.ts'

for(const [id,[name,stage,kind,,loc,,time]] of requests.entries()){
 const c=campaign()
 c.stage=stage
 c.zones=Array.from({length:4},(_,i)=>Object.assign(campaign(newGame(i,stage)).zones[0],{visited:true,recovery:90}))
 c.at=Math.max(0,loc)
 const s=c.zones[c.at],before=c.points
 assert.ok(accept(c,id))
 let n
 if(loc>=0){
  n=add(s,kind,0,0,'water',true)
  s.nodes=[n];s.links=[]
 }
 const w=weather(c)
 let elapsed=0
 while(c.job){
  if(n){
   const d=defs[kind]
   n.inv=empty()
   for(const key of d.inputs)n.inv[key]=1
   if(d.sink)n.inv[d.inputs[0]]=1
   if(kind==='digester'){n.inv.enzyme=0;n.food=[.45,.2,.1,.25]}
   s.pressure=10;s.bloom=5;s.time+=dt
   metabolism(s,w)
  }
  const funds=s.bio
  fulfil(c,()=>{})
  elapsed+=dt
  if(c.receipt?.ok)assert.equal(s.bio,funds+18)
  assert.ok(elapsed<=time)
 }
 assert.ok(c.receipt.ok,name)
 assert.equal(c.points,before+1)
 assert.equal(accept(c,id),false)
 console.log(name,elapsed,'of',time,'seconds')
}
