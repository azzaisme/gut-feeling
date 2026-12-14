import test from 'node:test'
import assert from 'node:assert/strict'
import {controller} from '../src/controller.ts'
test('gamepad respects dead zone, menu focus, held buttons, hollow mapping and disconnect',()=>{
 const {poll,move}=controller(),actions=[],turns=[]
 const tick=(i,menu=false,hollow=false,axes=[.15,0,0,0])=>poll({buttons:Array.from({length:16},(_,j)=>({pressed:i===j})),axes},menu,hollow,.1,(x,y)=>turns.push([x,y]),k=>actions.push(k))
 tick(13,true);tick(0,true);tick(0);tick(0)
 assert.deepEqual(actions,['next','accept'])
 assert.equal(move.x,0)
 tick(3,false,true);tick(5,false,true);tick(10,false,false,[0,-1,1,0])
 assert.deepEqual(actions.slice(-2),['KeyQ','KeyR'])
 assert.equal(move.run,true);assert.ok(move.y<=-1)
 assert.equal(turns.length,1)
 for(let i=0;i<2;i++)poll(null,false,false,0,null,k=>actions.push(k))
 assert.deepEqual(actions.slice(-2),['KeyR','KeyP'])
 assert.equal(move.y,0)
})
