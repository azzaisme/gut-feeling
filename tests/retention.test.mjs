import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,step} from '../src/campaign.ts'
import {accept,requestPace} from '../src/requests.ts'
import {layout} from '../src/plans.ts'

test('request board compares actual work with the remaining deadline',()=>{
 const c=campaign()
 assert.match(requestPace(c,0),/0.54\/s needed/)
 c.zones[0]=layout(c.zones[0],0).s
 assert.ok(accept(c,0))
 for(let i=0;i<32;i++)step(c)
 assert.ok(c.job.work>0)
 const old=JSON.stringify(c)
 assert.match(requestPace(c,0),/food\/s now/)
 assert.equal(JSON.stringify(c),old)
})

import {add,remove,undo,newGame} from '../src/sim.ts'
import {fulfil} from '../src/requests.ts'
test('removing empty buildings leaves no stash debris and undo restores automation',()=>{
 const s=newGame(0,6)
 let sensor=add(s,'vacuole',3,4,'water',false)
 const reg=add(s,'regulator',4,4)
 const valve=add(s,'valve',5,4)
 reg.rules=[{sensor:sensor.id,valve:valve.id,key:'water'}]
 const balance=s.bio
 for(let i=0;i<100;i++){
  assert.ok(remove(s,sensor))
  assert.equal(s.stash.length,0)
  assert.equal(reg.rules.length,0)
  assert.ok(undo(s))
  assert.equal(reg.rules.length,1)
  assert.equal(s.bio,balance)
  sensor=s.nodes.at(-1)
 }
})
test('expanding into a frontier does not invalidate a core network request',()=>{
 const c=campaign()
 c.stage=6
 c.zones=Array.from({length:4},(_,i)=>({...newGame(i,6),recovery:90}))
 assert.ok(accept(c,9))
 c.zones.push(newGame(4,6))
 fulfil(c,()=>{})
 assert.equal(c.job.work,.25)
 c.zones[1].links.push({id:100})
 fulfil(c,()=>{})
 assert.equal(c.receipt.ok,false)
})

test('harvest gestures spread locally, settle and respect reduced motion',async()=>{
 const {picked,cheer}=await import('../src/cheer.ts')
 const s={}
 picked(s,{x:0,z:0},0)
 assert.equal(cheer(s,0,0,.4,false),1)
 assert.equal(cheer(s,4,0,.2,false),0)
 assert.ok(cheer(s,4,0,.76,false)>0)
 assert.equal(cheer(s,0,0,.4,true),0)
 assert.equal(cheer(s,0,0,2,false),0)
 assert.equal(cheer({},0,0,.4,false),0)
})

test('undo cannot give an already reassigned valve two owners',()=>{
 const s=newGame(0,6)
 const sensor=add(s,'vacuole',3,4,'water',false)
 const a=add(s,'regulator',4,4),b=add(s,'regulator',4,6)
 const valve=add(s,'valve',5,4)
 a.rules=[{sensor:sensor.id,valve:valve.id,key:'water'}]
 assert.ok(remove(s,sensor))
 b.rules=[{sensor:b.id,valve:valve.id,key:'water'}]
 const before=JSON.stringify(s)
 assert.equal(undo(s),false)
 assert.equal(JSON.stringify(s),before)
})
