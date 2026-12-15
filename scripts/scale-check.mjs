// Synthetic load test. Seed construction funds and activate every district.
// Placement, costs, transfer, collisions and save validation use game code.
import assert from 'node:assert/strict'
import {campaign,openWorld,step} from '../src/campaign.ts'
import {plant,connect} from '../src/sim.ts'
import {parseSave} from '../src/saves.ts'
let book=campaign()
book.stage=6
book.zones[0].stage=6
openWorld(book)
let count=0,lines=0
for(const z of book.zones){
 z.visited=true
 z.bio=2000
 let last=null
 for(let row=-5;row<=5;row++)for(let col=-5;col<=5;col++){
  const n=plant(z,'relay',{x:col*1.7*(row%2?-1:1),z:row*1.7},null,'water')
  if(!n)continue
  if(last)assert.ok(connect(z,last,n,'water').id)
  else n.inv.water=8
  last=n
 }
 count+=z.nodes.length;lines+=z.links.length
}
assert.ok(count>=500&&lines>=400)
let bytes=0
for(let round=0;round<5;round++){
 for(let t=0;t<120;t++)step(book)
 const raw=JSON.stringify({book,quality:1,zoom:1,player:{x:0,z:6.66,yaw:0,pitch:0}})
 bytes=Math.max(bytes,Buffer.byteLength(raw))
 book=parseSave(raw).book
 assert.equal(book.zones.reduce((n,z)=>n+z.nodes.length,0),count)
 assert.equal(book.zones.reduce((n,z)=>n+z.links.length,0),lines)
}
console.log({count,lines,bytes,ticks:book.clock})
