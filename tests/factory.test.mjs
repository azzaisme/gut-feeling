import test from 'node:test'
import assert from 'node:assert/strict'
import {newGame,goal,valid,plant,connect,tick,status,harvest,evolve,period,remove,cap,health,active,dist} from '../classic/sim.ts'
let dt=.1
function advance(s,seconds,on=()=>{}){for(let i=0;i<seconds/dt;i++)tick(s,dt,on)}
function gather(s,n){for(let i=0;i<n;i++)assert.equal(harvest(s,i),true)}
test('a full fibre outlet stops sugar, the collector fills, recovery resources remain',()=>{
 let s=newGame();advance(s,50)
 assert.equal(s.nodes[1].inv.fibre,6);assert.equal(status(s.nodes[1]),'fibre full');assert.equal(s.nodes[0].inv.food,8);assert.equal(status(s.nodes[2]),'Needs sugar')
 let n=s.nodes[1].made;advance(s,30);assert.equal(s.nodes[1].made,n)
 let was=s.bio;assert.ok(harvest(s,0));assert.equal(s.bio,was+6)
 assert.equal(harvest(s,0),false);advance(s,26.2);assert.ok(harvest(s,0))
})
test('valid, affordable, well-spaced construction only, directed compatible links only, full refund',()=>{
 let s=newGame(),p={x:-1,z:4}
 assert.ok(!plant(s,'fermenter',p));gather(s,2)
 assert.ok(valid(s,'fermenter',s.nodes[1]));assert.ok(valid(s,'fermenter',s.buds[0]));assert.ok(valid(s,'fermenter',{x:14,z:0}));assert.ok(valid(s,'fermenter',p,p))
 let before=s.bio,m=plant(s,'fermenter',p)
 assert.ok(m);assert.equal(s.bio,before-10)
 assert.ok(connect(s,m,s.nodes[0]).error)
 let l=connect(s,m,s.nodes[1]);assert.equal(l.from,s.nodes[1].id);assert.equal(l.to,m.id)
 assert.equal(connect(s,m,s.nodes[1]).same,l)
 assert.equal(s.links.length,3);assert.ok(remove(s,m))
 assert.equal(s.links.length,2);assert.equal(s.bio,before);assert.equal(remove(s,s.nodes[1]),false)
})
test('two real bottlenecks, vent relief, one-time adaptation, load, split flow, recovery and post-game',()=>{
 let s=newGame();advance(s,26);gather(s,6)
 let [c,d]=s.nodes
 let f=plant(s,'fermenter',{x:-1,z:4});connect(s,d,f)
 advance(s,45);assert.equal(s.acids,4);assert.equal(status(f),'gas full');assert.equal(s.pts,0);assert.equal(evolve(s),false)
 let vent=plant(s,'vent',{x:3,z:4});connect(s,vent,f);advance(s,5);assert.ok(s.relief>0);assert.equal(s.pts,1)
 let time=period(s,d);assert.ok(evolve(s));assert.equal(period(s,d),time/2);assert.equal(evolve(s),false)
 advance(s,42);assert.equal(s.won,false);assert.equal(s.pts,0)
 let b=plant(s,'colony',{x:-4.5,z:-6});connect(s,b,d)
 let f2=plant(s,'fermenter',{x:3,z:-5});connect(s,d,f2)
 assert.ok(f2);assert.ok(b);assert.equal(goal(s)[3],'gas');connect(s,f2,vent)
 s=JSON.parse(JSON.stringify(s))
 let wins=0;advance(s,120,kind=>{if(kind==='win')wins++})
 assert.equal(wins,1);assert.equal(s.won,true);assert.equal(health(s),100)
 assert.equal(active(s,'colony'),2);assert.equal(active(s,'fermenter'),2)
 let n=s.acids;advance(s,8);assert.ok(s.acids>n)
 for(let node of s.nodes)for(let [key,num] of Object.entries(node.inv))assert.ok(num>=0&&num<=cap(key))
 assert.equal(s.nodes[1].made,s.acids+s.nodes.reduce((a,z)=>a+z.inv.fibre,0))
 assert.equal(s.acids,s.relief+s.nodes.reduce((a,z)=>a+z.inv.gas,0))
 assert.equal(s.fed+s.nodes.reduce((a,z)=>a+z.inv.sugar,0),s.nodes[1].made+3)
})
