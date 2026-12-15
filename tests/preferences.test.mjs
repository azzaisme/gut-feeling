import test from 'node:test'
import assert from 'node:assert/strict'
import {choices,cycle,options} from '../src/preferences.ts'

test('display options cycle through exactly the supported values',()=>{
 for(const [key,list] of Object.entries(choices)){
  let value=list[0]
  for(const expected of list){
   assert.equal(options({[key]:value})[key],expected)
   value=cycle(key,value)
  }
  assert.equal(value,list[0])
 }
})
test('damaged options do not hide controls, lose actions or unmute a slot',()=>{
 const p=options({scale:0,fov:-1,still:'false',sound:1,bindings:{KeyB:'KeyF'}},true,true)
 assert.equal(p.scale,1)
 assert.equal(p.fov,75)
 assert.equal(p.still,true)
 assert.equal(p.economy,true)
 assert.equal(p.sound,undefined)
 assert.deepEqual(p.bindings,{})
 const bindings={KeyB:'KeyF',KeyF:'KeyB'}
 assert.deepEqual(options({bindings}).bindings,bindings)
 assert.equal(options({sound:false}).sound,false)
})
