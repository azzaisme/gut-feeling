import test from 'node:test'
import assert from 'node:assert/strict'
import {newGame,add,connect,defs} from '../classic/sim.ts'
import {issue,network,catalogue} from '../classic/interface.ts'
test('Production distinguishes missing routes and fits a short line to the map',()=>{
 const s=newGame()
 s.nodes=[];s.links=[]
 const a=add(s,'collector',-4,-1),b=add(s,'splitter',-1,0)
 connect(s,a,b)
 assert.equal(issue(s,b),'Route protein')
 assert.equal(issue(s,a),'')
 const html=network(s,{},n=>n.kind)
 assert.match(html,/left:30%/);assert.match(html,/left:70%/)
 assert.match(html,/class="totals"/)
})
test('Build filters respect chapter locks and suggest the next machine',()=>{
 const s=newGame(),cards=i=>catalogue(s,{},2,'pump',i)
 assert.match(cards(0),/picked/)
 assert.doesNotMatch(cards(0),/Immune beacon/)
 assert.match(cards(4),/Immune beacon/)
 assert.match(cards(2),/Protein guild/)
 assert.doesNotMatch(cards(2),/Collector/)
})
