import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,step} from '../src/campaign.ts'
import {cradleGrowth,recoveryView,patchSize,neighbourSize} from '../src/recovery.ts'

test('the title stays lush across a new game and the opening recovery plateau',()=>{
 const book=campaign(),z=book.zones[0]
 assert.equal(cradleGrowth(z,true),1)
 for(let i=0;i<120;i++){
  step(book)
  assert.equal(cradleGrowth(z),0)
 }
 assert.equal(cradleGrowth({...z,index:1}),1)
 assert.equal(cradleGrowth({...z,recovery:90}),1)
})
test('plants and residents return in stages, then recede in reverse order',()=>{
 for(const size of [patchSize,neighbourSize]){
  const count=g=>Array.from({length:10},(_,i)=>size(g,i)).filter(x=>x>.01).length
  assert.ok(count(0)<=1)
  assert.ok(count(.45)>count(0)&&count(.45)<count(1))
  assert.equal(count(1),10)
 }
 const z={index:0,recovery:55},view=recoveryView()
 const sample=()=>view(z,false,false,.1)
 assert.equal(view(z,true,false,.1),1)
 assert.equal(sample(),0)
 z.recovery=90
 const start=sample()
 assert.ok(start>0&&start<1)
 assert.ok(sample()>start)
 z.recovery=55
 const decline=sample()
 assert.ok(sample()<decline)
 assert.equal(view(z,false,true,.1),0)
 assert.equal(view({...z,recovery:95},false,false,.1),1)
})
