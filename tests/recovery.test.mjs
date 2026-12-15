import test from 'node:test'
import assert from 'node:assert/strict'
import {saves,parseSave} from '../src/saves.ts'
import {campaign,travel,step} from '../src/campaign.ts'
import {delve} from '../src/frontier.ts'

const packet=()=>({book:campaign(),player:{x:0,z:6.66,yaw:0,pitch:0},quality:1,zoom:1})
test('v7 ignores a damaged last slot without losing either save',()=>{
 const map=new Map(),db=saves({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)})
 const good=packet()
 step(good.book)
 const original=db.write(1,good,null)
 const bad=packet()
 bad.book.zones[0].buds[1]=null
 const broken=db.write(2,bad,null)
 assert.equal(db.current(),1)
 assert.ok(db.read(2).broken)
 assert.equal(db.read(2).token,broken)
 assert.equal(db.read(1).token,original)
 assert.throws(()=>db.write(2,good,null))
})
test('v7 distinguishes an active hollow from a route left for later',()=>{
 const data=packet(),read=()=>parseSave(JSON.stringify(data))
 assert.equal(read().underground,undefined)
 data.underground=true
 assert.throws(read)
 const z=travel(data.book,4)
 delve(z)
 assert.ok(read().underground)
 data.underground=false
 assert.ok(read().book.zones[4].voyage.route)
 z.voyage.grafts=[0]
 assert.throws(read)
})

test('save validation rejects duplicate lines and inflated demolition payouts',()=>{
 for(const change of [
  z=>z.links.push({...z.links[0],id:z.next++}),
  z=>z.links[0].paid=999,
  z=>z.nodes[1].paid=999,
  z=>z.links[0].paid=-1
 ]){
  const data=packet()
  change(data.book.zones[0])
  assert.throws(()=>parseSave(JSON.stringify(data)))
 }
})

test('failed slot writes preserve the previous playable snapshot',()=>{
 let raw=null,full=false
 const db=saves({getItem:()=>raw,setItem:(k,v)=>{
  if(full)throw Error('Quota reached')
  if(k==='gut-feeling:v7')raw=v
 }})
 const data=packet(),before=db.write(1,data,null)
 step(data.book);full=true
 assert.throws(()=>db.write(1,data,before),/Quota/)
 assert.equal(db.read(1).data.book.clock,0)
 assert.equal(raw,before)
})
