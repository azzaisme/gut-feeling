import test from 'node:test'
import assert from 'node:assert/strict'
import {shiftStory} from '../src/shiftStory.ts'

test('the opening names the reason to build without revealing later chapters',()=>{
 const c={stage:1}
 assert.equal(shiftStory(c).length,1)
 assert.match(shiftStory(c)[0][1],/wants to sit at the table/)
 assert.deepEqual(c,{stage:1})
})
test('the closure unlocks only after the dinner survival test succeeds',()=>{
 assert.equal(shiftStory({stage:6,result:'loss'}).length,6)
 const chapters=shiftStory({stage:7,result:'win'})
 assert.equal(chapters.length,7)
 assert.equal(chapters.at(-1)[0],'The ordinary morning')
})
