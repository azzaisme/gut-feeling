import test from 'node:test'
import assert from 'node:assert/strict'
import {saves} from '../classic/saves.ts'
import {campaign} from '../classic/campaign.ts'
import {newGame} from '../classic/sim.ts'
function storage(){
 const map=new Map()
 return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}
}
const start=()=>({book:campaign(),player:{x:2,z:7},checkpoint:null})
test('Old saves appear in slot 1 without writing over them',()=>{
 const db=storage(),files=saves(db)
 db.setItem('gut-feeling:v3',JSON.stringify({player:{x:1},state:newGame()}))
 assert.equal(files.read(1).data.book.stage,1)
 const data=start();data.checkpoint='before dinner'
 db.setItem('gut-feeling:v4',JSON.stringify(data))
 assert.deepEqual(files.read(1).data,data)
 assert.equal(files.current(),1)
 assert.equal(files.read(2).data,null)
})
test('Three isolated campaigns, copy, last slot and confirmed replacement',()=>{
 const f=saves(storage()),a=start()
 a.checkpoint='first'
 f.write(1,a,null);f.write(2,a,null)
 a.book.zones[0].bio=200;a.checkpoint='third'
 f.write(3,a,null)
 assert.equal(f.current(),3)
 assert.equal(f.read(2).data.checkpoint,'first')
 const old=f.read(1)
 f.write(2,start(),f.read(2).token)
 assert.equal(f.current(),2)
 assert.equal(f.read(2).data.checkpoint,null)
 assert.deepEqual(f.read(1),old)
 assert.equal(f.read(3).data.book.zones[0].bio,200)
 assert.throws(()=>f.write(4,a,null))
})
test('Stale tabs and full storage cannot overwrite existing data',()=>{
 const db=storage(),f=saves(db),data=start()
 f.write(1,data,null)
 const old=f.read(1)
 assert.throws(()=>f.write(1,start(),null))
 db.setItem=()=>{throw Error('quota')}
 assert.throws(()=>f.write(1,start(),old.token))
 assert.deepEqual(f.read(1),old)
})
